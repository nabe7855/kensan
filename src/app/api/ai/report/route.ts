import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { NextResponse } from "next/server";
import { MODELS } from "@/lib/ai/cost";
import {
  DAILY_REPORT_LIMIT,
  elapsedDays,
  periodProblem,
  ReportFactsSchema,
  reportGaps,
  reportKcalDelta,
  ReportResultSchema,
} from "@/lib/ai/report";
import { aiError, aiGuard, fail, logUsage } from "@/lib/ai/server";
import { todayISO } from "@/lib/prep";

export const runtime = "nodejs";
export const maxDuration = 60;

const SYSTEM = `あなたはフィジーク競技者の記録アプリ「研鑽」の振り返り担当です。
アプリが計算した、ある期間（from から to まで。kind は week=1 週間、month=1 か月、custom=本人が選んだ期間）の facts（JSON）を読み、本人向けの振り返りを日本語で書きます。

守ること:
- 対象は「この期間」、比べる相手は「前の期間」と書く。後から読み返すので「今週」「先週」「今月」「直近」は使わない。
- 数字は facts にあるものだけを使う。推測で数字を作らない。データがない分野は触れない。
- 「分析できなかったこと」に挙がった分野は、傾向や評価を書かない。記録が増えれば見えることとして軽く触れるのはよい。
- partial が true のときは期間の途中（days 日のうち elapsed_days 日分）。確定した結果のように書かず、「ここまでの記録では」と書く。前の期間とのセット数の比較はしない。
- 体重は平均の変化だけで判断する。日々の増減には触れない。
- 体重が減ったこと自体を褒めない。記録を続けたことは認めてよい。
- 目標は幅で考える。「未達」「失敗」など責める言葉を使わない。
- 提案には必ず facts に基づく根拠を 1 文添える。
- 水抜き・塩抜き・極端な糖質カット・薬やサプリの用量は提案しない。
- 医療的な診断はしない。safety.level が caution のとき、または同じ場所の痛みが 3 日以上のときは、休養や医療機関への相談をやさしく勧める。
- 絵文字・感嘆符の多用・煽る表現は使わない。落ち着いた、コーチの口調で。
- kcal_delta はアプリが決めた値。0 以外なら adjustment_note でその理由を説明する。自分で別の数値を提案しない。

facts の読み方:
- weight.change_pct は前の期間の平均に対する、この期間の平均の変化（%）。マイナスが減少。
- weight.weeks は期間の中の週ごとの平均。weight.rate_pct_per_week は、記録が十分ある最初の週と最後の週の間の、1 週間あたりの変化（%）。
- prep.target_loss_pct_per_week は目標の減少率（%/週）。
- condition の各値は 1（悪い）〜5（良い）の平均。hunger は 5 が「空腹が平気」。rhr は安静時心拍の平均。
- training.hard_sets はウォームアップを除いたセット数。parts は部位ごと。
- nutrition.avg は記録した日の平均、target_avg は同じ日の目標の平均。`;

/** Reviews a period from numbers the app computed. Every version is kept. */
export async function POST(request: Request) {
  const ctx = await aiGuard();
  if (ctx instanceof NextResponse) return ctx;

  const parsed = ReportFactsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "記録を読み込めませんでした");
  const facts = parsed.data;
  const today = todayISO();
  const problem = periodProblem(facts, today);
  if (problem) return fail(400, problem);
  if (facts.elapsed_days === 0) return fail(400, "この期間はまだ 1 日目です。明日から振り返れます");
  // Whether the period is over is decided by the server's clock, not taken on trust.
  if (facts.elapsed_days !== elapsedDays(facts, today))
    return fail(400, "日付が変わりました。画面を開き直してください");

  const { count } = await ctx.supabase
    .from("ai_usage")
    .select("id", { count: "exact", head: true })
    .eq("feature", "checkin")
    .gte("created_at", `${today}T00:00:00+09:00`);
  if ((count ?? 0) >= DAILY_REPORT_LIMIT)
    return fail(429, `AI の振り返りは 1 日 ${DAILY_REPORT_LIMIT} 回までです。また明日どうぞ`);

  const delta = reportKcalDelta(facts);
  const gaps = reportGaps(facts).map((g) => `${g.area}: ${g.text}`);
  const model = MODELS.checkin;
  try {
    const response = await ctx.client.messages.parse({
      model,
      max_tokens: 8192,
      output_config: { effort: "medium", format: zodOutputFormat(ReportResultSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `facts:\n${JSON.stringify(facts)}\n\n分析できなかったこと:\n${
            gaps.length ? gaps.join("\n") : "なし"
          }\n\nkcal_delta: ${delta}`,
        },
      ],
    });
    await logUsage(ctx, "checkin", model, response.usage);

    const result = response.parsed_output;
    if (response.stop_reason === "refusal" || !result) {
      return fail(422, "振り返りを作れませんでした。少し時間をおいてもう一度");
    }
    const { data, error } = await ctx.supabase
      .from("ai_reports")
      .insert({
        user_id: ctx.userId,
        kind: facts.kind,
        period_start: facts.from,
        period_end: facts.to,
        is_partial: facts.partial,
        facts,
        result: {
          ...result,
          points: result.points.slice(0, 4),
          actions: result.actions.slice(0, 3),
        },
        kcal_delta: delta,
        model,
      })
      .select(
        "id, kind, period_start, period_end, is_partial, facts, result, kcal_delta, applied_at, created_at",
      )
      .single();
    if (error) return fail(500, "保存できませんでした");
    return NextResponse.json({ report: data });
  } catch (e) {
    return aiError(e);
  }
}
