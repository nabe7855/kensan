import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MODELS } from "@/lib/ai/cost";
import { MealPhotoSchema, photoDishes, photoItems, searchTerms } from "@/lib/ai/meal-photo";
import { aiError, aiGuard, fail, logUsage } from "@/lib/ai/server";
import { FOOD_COLUMNS, type Food } from "@/lib/nutrition";

export const runtime = "nodejs";
export const maxDuration = 30;

const Body = z.object({
  mediaType: z.literal("image/jpeg"),
  // The client shrinks the photo to about 1000 px; this is well above what that produces.
  data: z.string().min(100).max(2_000_000),
});

const SYSTEM = `You look at a photo of a meal and list what is on it, so the person can log it against their own food list.
- List each food the person would log separately (rice, grilled chicken, miso soup…), the largest first, at most 8. For a composed dish (カレーライス, 親子丼, ラーメン), list the dish itself, not its ingredients.
- name: the common Japanese name.
- search_terms: 1-2 short Japanese words to look it up in a food list, the most common word first (ごはん, 鶏むね, 卵). No brand names unless one is legible on a package.
- grams: your rough estimate of the edible weight from what is visible, or null if you cannot judge. The person corrects it, so do not hedge with a range.
- count: the number of pieces when it is naturally counted (eggs, rice balls, slices of bread), else null.
- Give no calories or nutrients, and no comment on the meal or the person.
- If the photo shows no food, set found to false and list nothing.`;

/** Lists what a meal photo shows, each with the registered foods it could be. Saves nothing. */
export async function POST(request: Request) {
  const ctx = await aiGuard();
  if (ctx instanceof NextResponse) return ctx;

  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "画像を読み込めませんでした");

  const model = MODELS.meal_photo;
  try {
    const response = await ctx.client.messages.parse({
      model,
      max_tokens: 4096,
      output_config: { effort: "low", format: zodOutputFormat(MealPhotoSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: body.data.mediaType, data: body.data.data },
            },
            { type: "text", text: "この写真に写っている食べ物を挙げてください。" },
          ],
        },
      ],
    });
    await logUsage(ctx, "meal_photo", model, response.usage);

    const reading = response.parsed_output;
    if (response.stop_reason === "refusal" || !reading) {
      return fail(422, "読み取れませんでした。検索から追加してください");
    }
    const dishes = photoDishes(reading);
    if (dishes.length === 0)
      return fail(422, "食べ物が見つかりませんでした。料理が大きく写るように撮り直してください");

    const find = async (term: string): Promise<Food[]> => {
      const { data } = await ctx.supabase
        .from("foods")
        .select(FOOD_COLUMNS)
        .or(`user_id.is.null,user_id.eq.${ctx.userId}`)
        .or(`name.ilike.%${term}%,aliases.ilike.%${term}%`)
        .limit(40);
      return (data ?? []) as Food[];
    };
    const hits = await Promise.all(
      dishes.map(async (d) => (await Promise.all(searchTerms(d).map(find))).flat()),
    );
    return NextResponse.json({ items: photoItems(dishes, hits) });
  } catch (e) {
    return aiError(e);
  }
}
