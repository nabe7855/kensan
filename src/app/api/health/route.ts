import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { healthSummary, keyFrom, parseHealth } from "@/lib/health-ingest";
import { todayISO } from "@/lib/prep";
import { supabaseEnv } from "@/lib/supabase/env";
import type { Database } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 15;

const reply = (status: number, ok: boolean, message: string) =>
  NextResponse.json({ ok, message }, { status });

/**
 * One day's values from the person's phone (an iPhone Shortcut reading Apple Health). There is
 * no session here: the request carries the person's key, and the database function finds whose
 * it is. Nothing can be read through this, and it can only add to that person's own days.
 */
export async function POST(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 4000) return reply(413, false, "送る内容が大きすぎます");
  const body: unknown = await request.json().catch(() => null);

  const key = keyFrom(request.headers, body);
  if (!key) return reply(401, false, "鍵がありません。アプリの設定で発行した鍵を入れてください");

  const parsed = parseHealth(body, todayISO());
  if (!parsed.ok) return reply(400, false, parsed.error);

  const { url, anonKey } = supabaseEnv();
  const supabase = createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("ingest_health", {
    p_key: key,
    p_date: parsed.date,
    p_data: { ...parsed.values, manual: parsed.manual },
  });
  if (error) {
    console.error("ingest_health", error.code, error.message);
    return reply(500, false, "保存できませんでした。少し時間をおいて試してください");
  }
  const result = data as { ok?: boolean; error?: string } | null;
  if (!result?.ok)
    return result?.error === "key"
      ? reply(401, false, "この鍵は使えません。取り消されていないか、設定で確かめてください")
      : reply(400, false, "この日付は受け取れません");

  return reply(200, true, `受け取りました（${parsed.date}）：${healthSummary(parsed.values)}`);
}
