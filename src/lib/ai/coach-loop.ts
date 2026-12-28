import type Anthropic from "@anthropic-ai/sdk";
import type { ToolResult } from "./coach-tools";

/** Lookups per question before the coach must answer with what it has. */
export const MAX_ROUNDS = 5;
/** Total size of looked-up records per question, so one question can't run up the bill. */
export const MAX_TOTAL_CHARS = 60_000;
/** Stop looking things up after this long; the route has 60 seconds in all. */
export const LOOKUP_MS = 30_000;

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export type CoachReply = { text: string; sources: string[] };

type Request = Pick<
  Anthropic.MessageCreateParamsNonStreaming,
  "messages" | "tool_choice" | "cache_control"
>;

/**
 * Asks, runs the lookups the model wants, and repeats until it answers. `onUsage` is called for
 * every request, including those before a failure, because they are all billed.
 */
export async function runCoach(opts: {
  create: (request: Request) => Promise<Anthropic.Message>;
  run: (name: string, input: unknown) => Promise<ToolResult>;
  messages: Anthropic.MessageParam[];
  onUsage: (usage: Usage) => void;
  now?: () => number;
}): Promise<CoachReply | null> {
  const now = opts.now ?? Date.now;
  const began = now();
  const messages = [...opts.messages];
  const sources: string[] = [];
  let chars = 0;

  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const last = round === MAX_ROUNDS || chars >= MAX_TOTAL_CHARS || now() - began > LOOKUP_MS;
    const response = await opts.create({
      messages,
      cache_control: { type: "ephemeral" },
      ...(last ? { tool_choice: { type: "none" } } : {}),
    });
    opts.onUsage(response.usage);

    if (response.stop_reason === "tool_use" && !last) {
      const calls = response.content.filter((b) => b.type === "tool_use");
      const results = await Promise.all(calls.map((c) => opts.run(c.name, c.input)));
      messages.push(
        { role: "assistant", content: response.content },
        {
          role: "user",
          content: calls.map((c, i): Anthropic.ToolResultBlockParam => {
            const r = results[i]!;
            const fits = chars + r.content.length <= MAX_TOTAL_CHARS;
            if (fits) {
              chars += r.content.length;
              if (r.source && !sources.includes(r.source)) sources.push(r.source);
            } else {
              chars = MAX_TOTAL_CHARS;
            }
            return {
              type: "tool_result",
              tool_use_id: c.id,
              content: fits
                ? r.content
                : "この質問で読める記録の量を超えました。ここまでの記録で答え、見られなかった分を伝えてください",
              ...(r.isError || !fits ? { is_error: true } : {}),
            };
          }),
        },
      );
      continue;
    }

    // A refusal or a cut-off answer is not something to show as advice.
    if (response.stop_reason !== "end_turn") return null;
    const text = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
    return text ? { text, sources } : null;
  }
  return null;
}
