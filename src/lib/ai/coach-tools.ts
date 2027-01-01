import { z } from "zod";
import { mondayOf } from "@/lib/analysis";
import { countdownLabel, contestStatus } from "@/lib/contest";
import { CROSS_CAUTION, crossFindings, dayFacts, goodBadDays } from "@/lib/cross-analysis";
import { maintenanceFromLogs } from "@/lib/cut-phases";
import { dayTypeFor, macrosFor, sumMacros, ZERO, type Macros } from "@/lib/nutrition";
import { addDaysISO, daysUntilContest } from "@/lib/prep";
import { isPhaseKind, PHASE_LABELS, seasonNow } from "@/lib/season";
import { evaluateSafety } from "@/lib/safety";
import { BODY_PARTS, exercisesOf, jstDate, sessionParts, type BodyPart } from "@/lib/sessions";
import { buildCheckinFacts } from "./checkin";
import { buildCoachProfile, splitSources } from "./coach";
import { jstTime } from "./daily";
import type { Records } from "./records-db";
import { KIND_LABELS, latestPerPeriod, type ReportKind } from "./report";
import {
  comparePeriods,
  conditionReport,
  exerciseHistory,
  matchExercises,
  mealReport,
  personalRecords,
  sleepAndTraining,
  targetReport,
  workoutDetail,
  type Period,
} from "./records";

/*
 * What the coach can look up. Each tool reads the signed-in person's own records on the server
 * and returns figures the app worked out. None of them writes anything.
 */

type Ctx = { records: Records; today: string };
type Outcome = {
  data: unknown;
  /** Shown to the user as what the answer drew on. */ source: string;
};

/** A problem the AI can act on, e.g. by asking for a shorter period. */
class ToolProblem extends Error {}

const DateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d))
  .describe("YYYY-MM-DD（日本時間）");
const PartKey = z
  .enum(BODY_PARTS.map((p) => p.key) as [BodyPart, ...BodyPart[]])
  .describe("chest=胸 back=背中 shoulders=肩 arms=腕 legs=脚 abs=腹");

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const span = ({ from, to }: Period) => (from === to ? md(from) : `${md(from)}〜${md(to)}`);

async function gymNames(records: Records) {
  const names = new Map((await records.gyms()).map((g) => [g.id, g.name]));
  return (id: string) => names.get(id);
}

function periodOf(from: string, to: string, maxDays: number): Period {
  if (from > to) throw new ToolProblem("from は to 以前の日付にしてください");
  if (daysUntilContest(to, from) + 1 > maxDays)
    throw new ToolProblem(`一度に見られるのは ${maxDays} 日までです。期間を短くしてください`);
  return { from, to };
}

function tool<S extends z.ZodObject>(
  name: string,
  description: string,
  input: S,
  run: (args: z.infer<S>, ctx: Ctx) => Promise<Outcome>,
) {
  return {
    name,
    description,
    input,
    run: (raw: unknown, ctx: Ctx) => {
      // Models sometimes send null for "not given".
      const cleaned =
        raw && typeof raw === "object"
          ? Object.fromEntries(Object.entries(raw).filter(([, v]) => v !== null && v !== ""))
          : {};
      const parsed = input.safeParse(cleaned);
      if (!parsed.success)
        throw new ToolProblem(
          `入力が正しくありません: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`,
        );
      return run(parsed.data, ctx);
    },
  };
}

async function overview({ records, today }: Ctx) {
  const start = addDaysISO(today, -6);
  const from = addDaysISO(today, -34);
  const [profile, prep, checkins, sessions, meals, targets] = await Promise.all([
    records.profile(),
    records.prep(),
    records.checkins(from, today),
    records.sessions(from, today),
    records.meals(addDaysISO(today, -21), today),
    records.targets(),
  ]);
  const macros: Record<string, Macros> = {};
  for (const m of meals) {
    if (!m.eaten_at) continue;
    macros[m.date] = sumMacros([
      macros[m.date] ?? ZERO,
      ...m.items.map((i) => macrosFor(i.food, i.grams)),
    ]);
  }
  const workouts = sessions.map((s) => ({
    date: jstDate(s.started_at),
    hardSets: s.sets.filter((x) => x.set_type !== "warmup" && (x.reps ?? 0) > 0).length,
    joint: s.joint,
    pain_areas: s.pain_areas ?? [],
  }));
  const phase =
    profile?.training_phase === "bulk" || profile?.training_phase === "cut"
      ? profile.training_phase
      : "maintain";
  const safety = evaluateSafety({
    checkins,
    workouts,
    today,
    trackLibido: profile?.track_libido ?? true,
    cutting: phase === "cut",
  });
  const facts = buildCheckinFacts({
    weekStart: start,
    phase,
    prep: prep ? { contestDate: prep.contest_date, weeklyRatePct: prep.weekly_rate_pct } : null,
    checkins,
    macros,
    targets,
    workouts,
    safety,
  });
  const intake = Object.fromEntries(
    Object.entries(macros)
      .filter(([d]) => d < today)
      .map(([d, m]) => [d, m.kcal]),
  );
  const energy = buildCoachProfile({
    heightCm: profile?.height_cm ?? null,
    sex: profile?.sex ?? null,
    birthYear: profile?.birth_year ?? null,
    today,
    weightAvgKg: facts.weight.avg,
    maintenanceKcal: maintenanceFromLogs(
      checkins.filter((c) => c.date >= addDaysISO(today, -21)),
      intake,
    ),
  });
  return { start, facts, safety, energy };
}

export const TOOLS = [
  tool(
    "get_overview",
    "直近 7 日の平均（体重・食事・トレ量・体調）と、その前の 7 日との差、注意サイン、基礎代謝と維持カロリーの推定値。全体的な相談や「調子はどう？」のような質問で最初に使う。",
    z.object({}),
    async (_, ctx) => {
      const { start, facts, safety, energy } = await overview(ctx);
      return {
        data: {
          period: { from: start, to: ctx.today, note: "今日を含む直近 7 日。前の 7 日と比較" },
          ...facts,
          safety: {
            level: safety.level,
            signals: safety.signals.map((s) => ({ title: s.title, reason: s.reason, tip: s.tip })),
          },
          estimates: {
            bmr_kcal: energy.bmr_kcal,
            maintenance_kcal: energy.maintenance_kcal,
            note: "登録値ではなくアプリの推定。null は記録か設定が足りず出せない",
          },
        },
        source: `直近 7 日の集計 ${span({ from: start, to: ctx.today })}`,
      };
    },
  ),
  tool(
    "get_workouts",
    "トレーニングの全内容（ジム・種目・1 セットごとの重量と回数・片手ずつ／両手の合計・補助あり・ウォームアップ・セット間隔・時間・ボリューム）。「前回の背中トレ」は body_part=back, latest=1（期間は不要）。特定の日は from と to に同じ日付。",
    z.object({
      from: DateStr.optional(),
      to: DateStr.optional(),
      body_part: PartKey.optional(),
      latest: z.number().int().min(1).max(8).optional().describe("新しい順に何回分か"),
    }),
    async ({ from, to, body_part, latest }, { records, today }) => {
      const end = to ?? today;
      const match = (list: Awaited<ReturnType<Records["sessions"]>>) =>
        list
          .filter((s) => !body_part || sessionParts(s, BODY_PARTS.length).includes(body_part))
          .sort((a, b) => b.started_at.localeCompare(a.started_at));
      let period: Period;
      let found;
      if (from) {
        period = periodOf(from, end, 366);
        found = match(await records.sessions(period.from, period.to));
      } else {
        // Recent weeks first; look back a year only when that isn't enough.
        period = { from: addDaysISO(end, -60), to: end };
        found = match(await records.sessions(period.from, period.to));
        if (found.length < (latest ?? 1)) {
          period = { from: addDaysISO(end, -365), to: end };
          found = match(await records.sessions(period.from, period.to));
        }
      }
      const shown = found.slice(0, latest ?? 8);
      const gymName = shown.some((s) => s.gym_id) ? await gymNames(records) : undefined;
      return {
        data: {
          searched_period: period,
          matching_workouts: found.length,
          shown: shown.length,
          workouts: shown.map((s) => workoutDetail(s, gymName)),
        },
        source: shown.length
          ? `トレーニング ${[...new Set(shown.map((s) => md(jstDate(s.started_at))))].reverse().join("・")}`
          : `トレーニング ${span(period)}（記録なし）`,
      };
    },
  ),
  tool(
    "get_exercise_history",
    "1 つの種目の推移（日ごとの全セット、最高重量、推定1RM、ボリューム、期間の最初と最後の差）と分析（期間内のベスト更新、同じ重量でのセットごとの回数の落ち方、休憩と回数）。ジムや重さの書き方が違う記録は混ぜず、いちばん最近の書き方だけを集計する（recorded_as）。種目名の一部でも探せる。screen はその種目の分析画面。",
    z.object({
      exercise: z.string().min(1).max(60).describe("種目名（日本語）"),
      from: DateStr,
      to: DateStr,
    }),
    async ({ exercise, from, to }, { records }) => {
      const period = periodOf(from, to, 366);
      const [all, sessions] = await Promise.all([
        records.exercises(),
        records.sessions(period.from, period.to),
      ]);
      const done = new Set(sessions.flatMap((s) => s.sets.map((x) => x.exercise_id)));
      const matches = matchExercises(all, exercise);
      const recorded = matches.filter((e) => done.has(e.id)).slice(0, 4);
      const notes = await records.exerciseNotes(recorded.map((e) => e.id));
      const gymName = sessions.some((s) => s.gym_id) ? await gymNames(records) : undefined;
      return {
        data: recorded.length
          ? {
              period,
              exercises: recorded.map((e) => ({
                name: e.name_ja,
                equipment: e.equipment,
                user_note: notes.get(e.id)?.slice(0, 200) ?? null,
                ...exerciseHistory(sessions, e.id, 20, gymName),
              })),
            }
          : {
              period,
              result: matches.length ? "この期間に記録なし" : "その名前の種目が見つからない",
              matching_names: matches.slice(0, 5).map((e) => e.name_ja),
              exercises_recorded_in_period: all
                .filter((e) => done.has(e.id))
                .map((e) => e.name_ja)
                .slice(0, 40),
            },
        source: `${recorded[0]?.name_ja ?? exercise.slice(0, 30)}の記録 ${span(period)}`,
      };
    },
  ),
  tool(
    "get_training_summary",
    "期間のトレ回数・ハードセット数・ボリュームを、部位別・筋群別・細かい部位別（胸の上中下、肩の前中後、広背筋など。主動筋と補助を別々）に集計。本人が決めた週の目標セット数も返す。compare_from と compare_to を渡すと 2 つの期間の差も出る。今週と先週の比較などに使う。週は月曜始まり。",
    z.object({
      from: DateStr,
      to: DateStr,
      compare_from: DateStr.optional(),
      compare_to: DateStr.optional(),
    }),
    async (a, { records, today }) => {
      const current = periodOf(a.from, a.to, 366);
      if (!!a.compare_from !== !!a.compare_to)
        throw new ToolProblem("compare_from と compare_to は両方渡してください");
      const before =
        a.compare_from && a.compare_to ? periodOf(a.compare_from, a.compare_to, 366) : null;
      const [targets, ...lists] = await Promise.all([
        records.setTargets(),
        ...[current, ...(before ? [before] : [])].map((p) => records.sessions(p.from, p.to)),
      ]);
      const sessions = [...new Map(lists.flat().map((s) => [s.id, s])).values()];
      return {
        data: comparePeriods(sessions, current, before, today, targets),
        source: `トレーニング集計 ${span(current)}${before ? `（比較 ${span(before)}）` : ""}`,
      };
    },
  ),
  tool(
    "get_personal_records",
    "期間内に行った種目ごとに、自己ベスト（推定1RM・最高重量・同じ重量以上での回数）を更新したかを、それ以前の全記録と比べて判定する。",
    z.object({ from: DateStr, to: DateStr, body_part: PartKey.optional() }),
    async ({ from, to, body_part }, { records }) => {
      const period = periodOf(from, to, 93);
      const sessions = await records.sessions(period.from, period.to);
      const groups = body_part
        ? (BODY_PARTS.find((p) => p.key === body_part)!.groups as readonly string[])
        : null;
      const names = new Map<string, string>();
      for (const s of sessions)
        for (const e of exercisesOf(s))
          if (!groups || groups.includes(e.sets[0]?.exercise?.muscle_groups[0] ?? ""))
            names.set(e.exerciseId, e.name);
      const history = await records.setHistory([...names.keys()], period.to);
      return {
        data: {
          period,
          workouts_in_period: sessions.length,
          exercises: personalRecords(
            history,
            period,
            [...names].map(([id, name]) => ({ id, name })),
          ),
        },
        source: `自己ベスト ${span(period)}`,
      };
    },
  ),
  tool(
    "get_meals",
    "食事の記録。10 日以内なら食事ごとの時刻・食品名・グラム・PFC・塩分、それより長い期間は 1 日ごとの合計。その日に有効だった目標との差、トレ日とオフ日の平均も出る。",
    z.object({ from: DateStr, to: DateStr }),
    async ({ from, to }, { records, today }) => {
      const period = periodOf(from, to, 93);
      const [meals, targets, trainedDates, overrides] = await Promise.all([
        records.meals(period.from, period.to),
        records.targets(),
        records.trainedDates(period.from, period.to),
        records.overrides(period.from, period.to),
      ]);
      const detail = daysUntilContest(period.to, period.from) < 10;
      return {
        data: mealReport({ period, today, meals, targets, trainedDates, overrides, detail }),
        source: `食事 ${span(period)}`,
      };
    },
  ),
  tool(
    "get_condition",
    "体重（測った時刻つき）・空腹・睡眠・気分・活力・性欲・便通・塩分の感覚・心拍・体温・痛み・メモ。本人の iPhone（Apple Health）から届いていれば、歩数・睡眠時間・消費カロリーも。31 日以内は日ごと、長い期間は週平均。",
    z.object({ from: DateStr, to: DateStr }),
    async ({ from, to }, { records, today }) => {
      const period = periodOf(from, to, 366);
      const [rows, health] = await Promise.all([
        records.checkins(period.from, period.to),
        // Most people send nothing from a phone; the report is the same without it.
        records.healthDays(period.from, period.to).catch(() => []),
      ]);
      return {
        data: conditionReport(rows, period, today, health),
        source: `体重・体調 ${span(period)}`,
      };
    },
  ),
  tool(
    "get_sleep_and_training",
    "睡眠の自己評価と、その日のトレ（推定1RM の前回比・セット数）を並べて集計。睡眠とトレの関係を聞かれたときに使う。",
    z.object({ from: DateStr, to: DateStr }),
    async ({ from, to }, { records }) => {
      const period = periodOf(from, to, 186);
      // Earlier sessions give the first workouts something to compare with.
      const [sessions, rows] = await Promise.all([
        records.sessions(addDaysISO(period.from, -30), period.to),
        records.checkins(period.from, period.to),
      ]);
      return {
        data: sleepAndTraining(sessions, rows, period),
        source: `睡眠とトレーニング ${span(period)}`,
      };
    },
  ),
  tool(
    "get_cross_analysis",
    "記録どうしの関係を、日をグループに分けた平均で比べた結果：炭水化物と翌朝の体重、前日の塩分と体重、便通と体重、最後の食事の時刻と睡眠、睡眠とトレ、前日の炭水化物とトレ、前日のトレ量と翌朝の活力、調子の良い日・悪い日の違い。食事が体重や睡眠にどう響いているか、何が調子に関係していそうかを聞かれたときに使う。期間は 8〜24 週が目安。enough が false の項目は傾向を語らない。相関であって原因ではない。",
    z.object({ from: DateStr, to: DateStr }),
    async ({ from, to }, { records, today }) => {
      const period = periodOf(from, to, 186);
      // Today is unfinished; earlier workouts give the first ones something to compare with.
      const end = period.to >= today ? addDaysISO(today, -1) : period.to;
      const [checkins, meals, sessions] = await Promise.all([
        records.checkins(period.from, period.to),
        records.meals(period.from, end),
        records.sessions(addDaysISO(period.from, -30), period.to),
      ]);
      const days = dayFacts({ from: period.from, to: period.to, checkins, meals, sessions });
      const goodBad = goodBadDays(days);
      return {
        data: {
          period,
          days_with_weight: days.filter((d) => d.weightKg !== null).length,
          days_with_meals: days.filter((d) => d.kcal !== null).length,
          training_days: days.filter((d) => d.trained).length,
          caution: CROSS_CAUTION,
          comparisons: crossFindings(days).map((f) => ({
            what: f.title,
            measured: `${f.outcome}の平均${f.unit ? `（${f.unit}）` : ""}`,
            days_compared: f.pairs,
            enough: f.enough,
            gap_stands_out_from_daily_scatter: f.enough ? f.clear : null,
            groups: f.groups.map((g) => ({ group: g.label, days: g.days, average: g.mean })),
            summary: f.summary,
            how_it_was_calculated: f.basis,
          })),
          good_and_bad_days: {
            good_days: goodBad.goodDays,
            bad_days: goodBad.badDays,
            enough: goodBad.enough,
            ...(goodBad.enough
              ? {
                  averages: goodBad.rows.map((r) => ({
                    what: r.label,
                    unit: r.unit === "時" ? "時（24 時間表記、21.5 は 21:30）" : r.unit,
                    good_days: r.good,
                    bad_days: r.bad,
                  })),
                }
              : {}),
            how_it_was_calculated: goodBad.basis,
          },
          screen: "/analysis/cross",
        },
        source: `記録どうしの関係 ${span(period)}`,
      };
    },
  ),
  tool(
    "get_nutrition_targets",
    "栄養目標（トレ日・オフ日）。現在有効なもの、これから始まる予定、過去のものを分けて返す。",
    z.object({}),
    async (_, { records, today }) => {
      const [targets, trained, overrides] = await Promise.all([
        records.targets(),
        records.trainedDates(today, today),
        records.overrides(today, today),
      ]);
      const type = dayTypeFor(trained.has(today), overrides.get(today) ?? null);
      return { data: targetReport(targets, today, type), source: "栄養目標" };
    },
  ),
  tool(
    "get_profile_and_goals",
    "身長・年齢・性別・時期（増量/維持/減量）・記録の設定、プレップの目標体重と理由、これからの大会と終わった大会（大会ごとの目標・結果・振り返り）、年間計画のフェーズ。",
    z.object({}),
    async (_, { records, today }) => {
      const [profile, prep, contests, phases] = await Promise.all([
        records.profile(),
        records.prep(),
        records.contests(),
        records.seasonPhases(),
      ]);
      const plan = phases.flatMap((p) => (isPhaseKind(p.kind) ? [{ ...p, kind: p.kind }] : []));
      const season = seasonNow(plan, today);
      const phaseLine = (p: (typeof plan)[number]) => ({
        phase: PHASE_LABELS[p.kind],
        from: p.start_date,
        to: p.end_date,
        note: p.note?.slice(0, 200) ?? null,
      });
      const body = buildCoachProfile({
        heightCm: profile?.height_cm ?? null,
        sex: profile?.sex ?? null,
        birthYear: profile?.birth_year ?? null,
        today,
        weightAvgKg: null,
        maintenanceKcal: null,
      });
      const status = contestStatus(contests, prep?.contest_date, today);
      return {
        data: {
          height_cm: body.height_cm,
          sex: body.sex,
          age: body.age,
          training_phase:
            { bulk: "増量", maintain: "維持", cut: "減量" }[profile?.training_phase ?? ""] ?? null,
          contest_status: {
            upcoming: "次の大会あり",
            finished: "登録した大会は終了・次は未設定",
            unset: "大会は未設定",
          }[status.state],
          prep: prep && {
            contest_name: prep.contest_name,
            contest_date: prep.contest_date,
            countdown: countdownLabel(prep.contest_date, today),
            start_date: prep.start_date,
            start_weight_kg: prep.start_weight_kg,
            target_weight_kg: prep.target_weight_kg,
            target_loss_pct_per_week: prep.weekly_rate_pct,
            why: prep.why_text?.slice(0, 400) ?? null,
          },
          contests: contests.map((c) => ({
            name: c.name,
            date: c.date,
            category: c.category,
            location: c.location,
            note: c.note?.slice(0, 200) ?? null,
            countdown: countdownLabel(c.date, today),
            goal: c.goal?.slice(0, 300) ?? null,
            target_weight_kg: c.target_weight_kg,
            result: c.result,
            stage_weight_kg: c.stage_weight_kg,
            reflection: c.reflection?.slice(0, 600) ?? null,
          })),
          year_plan: {
            meaning:
              "本人が立てた年間の計画。設定の時期（training_phase）や目標は自動では変わらない",
            now: season.current
              ? { ...phaseLine(season.current), days_left: season.current.daysLeft }
              : "今日は計画のどの期間にも入っていない",
            next: season.next
              ? { ...phaseLine(season.next), starts_in_days: season.next.startsIn }
              : null,
            all: plan.filter((p) => p.end_date >= addDaysISO(today, -180)).map(phaseLine),
            link: "/plan/year",
          },
          not_stored_in_app: "筋力の目標",
          link: "/contest",
        },
        source: "プロフィールと大会",
      };
    },
  ),
  tool(
    "get_saved_items",
    "登録してあるもの。routines=トレのルーティン、meal_sets=マイ定食、fridge=冷蔵庫にある食品。",
    z.object({ kind: z.enum(["routines", "meal_sets", "fridge"]) }),
    async ({ kind }, { records }) => {
      if (kind === "routines") {
        const list = await records.routines();
        return {
          data: list.map((r) => ({
            name: r.name,
            weekdays: r.weekdays.map((d) => "日月火水木金土"[d % 7]).join(""),
            exercises: [...r.routine_exercises]
              .sort((a, b) => a.order_idx - b.order_idx)
              .map((e) => ({
                name: e.exercises?.name_ja ?? "",
                sets: e.target_sets,
                reps: e.target_reps,
                rir: e.target_rir,
                rest_sec: e.rest_sec,
              })),
          })),
          source: "ルーティン",
        };
      }
      const per100 = (f: Macros & { name: string }) => ({
        name: f.name,
        per_100g: `${Math.round(f.kcal)}kcal P${f.protein_g} F${f.fat_g} C${f.carb_g}`,
      });
      if (kind === "fridge") {
        const list = await records.fridge();
        return {
          data: list.flatMap((r) => (r.foods ? [per100(r.foods)] : [])).slice(0, 100),
          source: "冷蔵庫",
        };
      }
      const list = await records.mealSets();
      return {
        data: list.slice(0, 40).map((t) => {
          const items = t.meal_template_items.flatMap((i) =>
            i.foods ? [{ grams: i.grams, food: i.foods }] : [],
          );
          const m = sumMacros(items.map((i) => macrosFor(i.food, i.grams)));
          return {
            name: t.name,
            group: t.group_name,
            total: `${Math.round(m.kcal)}kcal P${Math.round(m.protein_g)} F${Math.round(m.fat_g)} C${Math.round(m.carb_g)}`,
            foods: items.map((i) => `${i.food.name} ${i.grams}g`),
          };
        }),
        source: "マイ定食",
      };
    },
  ),
  tool(
    "search_foods",
    "食品を名前で探す。食事の記録カード（propose_meal）を作る前に、食べたものごとに呼ぶ。本人が登録した食品が先に並ぶ。数値は 100 g あたり。見つからなければ別の呼び方で 1 回だけ探し直し、それでもなければ栄養を推測せず、食事タブで食品を追加するよう本人に伝える。",
    z.object({ query: z.string().min(1).max(30).describe("食品名。例：鶏むね、ごはん、卵") }),
    async ({ query }, { records }) => {
      const hits = (await records.foodSearch(query))
        .sort((a, b) => Number(!!b.user_id) - Number(!!a.user_id) || a.name.length - b.name.length)
        .slice(0, 8);
      return {
        data: {
          foods: hits.map((f) => ({
            food_id: f.id,
            name: f.name,
            ...(f.user_id ? { registered_by_the_person: true } : {}),
            per_100g: sumMacros([macrosFor(f, 100)]),
            ...(f.unit_name && f.unit_grams
              ? { one_unit: `1${f.unit_name} = ${f.unit_grams} g` }
              : {}),
          })),
          ...(hits.length === 0 ? { note: "この名前の食品は見つかりませんでした" } : {}),
        },
        source: `食品「${query}」`,
      };
    },
  ),
  tool(
    "search_past_consultations",
    "過去のコーチとの会話をキーワードで探し、最近のレポート（週・月・期間指定の振り返り）も返す。「前に相談した〇〇」のときに使う。過去の回答にある数字は古いので、今の値は別のツールで確かめる。",
    z.object({ keyword: z.string().min(1).max(40) }),
    async ({ keyword }, { records }) => {
      const [messages, reviews] = await Promise.all([
        records.pastMessages(keyword),
        records.reviews(),
      ]);
      return {
        data: {
          messages: messages.map((m) => ({
            at: `${jstDate(m.created_at)} ${jstTime(m.created_at)}`,
            who: m.role === "user" ? "本人" : "コーチ",
            text: splitSources(m.content).text.slice(0, 400),
          })),
          reports: latestPerPeriod(reviews)
            .slice(0, 4)
            .map((r) => ({
              period: `${r.period_start}〜${r.period_end}`,
              kind: KIND_LABELS[r.kind as ReportKind] ?? r.kind,
              ...(r.is_partial ? { written_before_the_period_ended: true } : {}),
              summary: (r.result as { summary?: string } | null)?.summary?.slice(0, 300) ?? null,
            })),
          screen: "/checkin",
        },
        source: `過去の相談「${keyword}」`,
      };
    },
  ),
];

/** Longest result sent to the AI. Past this it is asked to narrow the period instead. */
export const MAX_RESULT_CHARS = 24_000;

/** Tool definitions for the API. The order and text never vary, so the prompt can be cached. */
export const TOOL_DEFS = TOOLS.map((t) => {
  const schema = z.toJSONSchema(t.input, { io: "input" });
  delete schema.$schema;
  return {
    name: t.name,
    description: t.description,
    input_schema: { ...schema, type: "object" as const },
  };
});

export type ToolResult = { content: string; isError: boolean; source: string | null };

/** Runs one lookup. Problems come back as text the AI can act on, never as an exception. */
export async function runTool(name: string, input: unknown, ctx: Ctx): Promise<ToolResult> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { content: "そのツールはありません", isError: true, source: null };
  try {
    const { data, source } = await t.run(input, ctx);
    const content = JSON.stringify(data);
    if (content.length > MAX_RESULT_CHARS)
      return {
        content: "結果が長すぎます。期間を短くするか、回数や部位を絞ってください",
        isError: true,
        source: null,
      };
    return { content, isError: false, source };
  } catch (e) {
    if (e instanceof ToolProblem) return { content: e.message, isError: true, source: null };
    console.error("coach tool failed", name, e);
    return {
      content: "記録を読み込めませんでした。記録がないのではなく、取得に失敗しています",
      isError: true,
      source: null,
    };
  }
}

const WEEKDAYS = "日月火水木金土";
/** Dates the AI needs for "yesterday" or "last week", worked out here in Japan time. */
export function calendarNote(today: string): string {
  const monday = mondayOf(today);
  const wd = (d: string) => `${d}（${WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]}）`;
  return [
    `今日: ${wd(today)}`,
    `昨日: ${wd(addDaysISO(today, -1))}`,
    `今週（月曜始まり・途中）: ${monday}〜${today}`,
    `先週: ${addDaysISO(monday, -7)}〜${addDaysISO(monday, -1)}`,
    `直近 7 日: ${addDaysISO(today, -6)}〜${today}`,
    `直近 1 か月: ${addDaysISO(today, -30)}〜${today}`,
  ].join("\n");
}
