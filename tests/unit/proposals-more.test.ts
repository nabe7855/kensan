import { describe, expect, it } from "vitest";
import { recordProposals, type ProposalSources } from "@/lib/ai/proposals";
import {
  findContest,
  joinDayNote,
  noteText,
  routinePayload,
  routineWhen,
  type ContestChangeProposal,
  type NoteProposal,
  type RoutineProposal,
} from "@/lib/ai/proposals-more";
import { NO_DETAILS, type Contest } from "@/lib/contest";

const today = "2026-12-31";
const contest = (over: Partial<Contest>): Contest => ({
  id: "c1",
  name: "東京オープン",
  date: "2027-05-16",
  category: null,
  location: null,
  note: null,
  ...NO_DETAILS,
  ...over,
});

function setup(over: Partial<ProposalSources> = {}) {
  let n = 0;
  return recordProposals({
    today,
    slots: ["朝", "昼", "夜"],
    newId: () => `id-${++n}`,
    sources: {
      checkins: async () => [],
      meals: async () => [],
      foodsByIds: async () => [],
      exercises: async () => [
        { id: "ex-bench", name_ja: "ベンチプレス", name_en: "Bench Press" },
        { id: "ex-incline", name_ja: "インクラインベンチプレス", name_en: null },
        { id: "ex-pullup", name_ja: "懸垂", name_en: "Pull Up" },
      ],
      workoutsOn: async () => 0,
      targets: async () => [],
      contests: async () => [],
      dayNote: async () => null,
      exerciseNote: async () => null,
      contestRoutines: async () => [],
      contestList: async () => [
        contest({}),
        contest({ id: "c0", name: "関東選手権", date: "2026-10-04", goal: "予選通過" }),
      ],
      ...over,
    },
  });
}

describe("notes", () => {
  it("keeps the person's words, within the limit", () => {
    expect(noteText("day", "  右肩に違和感  ")).toBe("右肩に違和感");
    expect(noteText("exercise", "シート 4\n グリップ広め")).toBe("シート 4 グリップ広め");
    expect(noteText("day", "あ".repeat(141))).toBeNull();
    expect(noteText("exercise", "あ".repeat(121))).toBeNull();
  });

  it("adds to a day's note instead of replacing it", () => {
    expect(joinDayNote(null, "外食")).toBe("外食");
    expect(joinDayNote("寝不足", "外食")).toBe("寝不足\n外食");
    expect(joinDayNote("寝不足\n外食", "外食")).toBeNull();
    expect(joinDayNote("あ".repeat(139), "外食")).toBeNull();
  });

  it("proposes a day note after what is already there", async () => {
    const p = setup({ dayNote: async () => "寝不足" });
    const r = await p.run("propose_note", { target: "day", date: today, text: "右肩に違和感" });
    expect(r.isError).toBe(false);
    expect(r.content).toContain("後ろに足す");
    expect(p.proposals[0]).toEqual({
      id: "id-1",
      kind: "note",
      target: "day",
      date: today,
      text: "寝不足\n右肩に違和感",
      current: "寝不足",
    });
  });

  it("refuses a day outside the window, and a note that no longer fits", async () => {
    const p = setup({ dayNote: async () => "あ".repeat(138) });
    expect(
      (await p.run("propose_note", { target: "day", date: "2026-12-01", text: "x" })).isError,
    ).toBe(true);
    expect(
      (await p.run("propose_note", { target: "day", date: "2027-01-01", text: "x" })).isError,
    ).toBe(true);
    const r = await p.run("propose_note", { target: "day", date: today, text: "外食した" });
    expect(r.isError).toBe(true);
    expect(r.content).toContain("140");
    expect(p.proposals).toHaveLength(0);
  });

  it("finds the exercise by the person's own name for it, and says when a note is replaced", async () => {
    const p = setup({ exerciseNote: async () => "シート 3" });
    const r = await p.run("propose_note", { target: "exercise", exercise: "懸垂", text: "順手で" });
    expect(r.content).toContain("書き換わります");
    const card = p.proposals[0] as NoteProposal & { target: "exercise" };
    expect([card.exercise_id, card.exercise_name, card.text, card.current]).toEqual([
      "ex-pullup",
      "懸垂",
      "順手で",
      "シート 3",
    ]);
  });

  it("asks which exercise when the name fits several, and refuses an unknown one", async () => {
    const p = setup();
    const many = await p.run("propose_note", { target: "exercise", exercise: "ベンチ", text: "x" });
    expect(many.isError).toBe(true);
    expect(many.content).toContain("インクラインベンチプレス");
    const none = await p.run("propose_note", { target: "exercise", exercise: "謎", text: "x" });
    expect(none.isError).toBe(true);
    expect(p.proposals).toHaveLength(0);
  });
});

describe("pre-contest routine", () => {
  it("checks the item and words when it comes up", () => {
    expect(routinePayload({ id: "r", title: " ポージング ", days_before: 7, daily: true })).toEqual(
      {
        id: "r",
        title: "ポージング",
        days_before: 7,
        daily: true,
      },
    );
    expect(routinePayload({ id: "r", title: "", days_before: 7, daily: false })).toBeNull();
    expect(routinePayload({ id: "r", title: "x", days_before: 121, daily: false })).toBeNull();
    expect(routinePayload({ id: "r", title: "x", days_before: 1.5, daily: false })).toBeNull();
    expect(routineWhen({ days_before: 7, daily: true })).toBe("7 日前から毎日");
    expect(routineWhen({ days_before: 0, daily: false })).toBe("当日");
  });

  it("proposes a new item once, and not one that is already there", async () => {
    const p = setup({
      contestRoutines: async () => [{ title: "タンニング", days_before: 2, daily: false }],
    });
    const input = { title: "ポージング練習 30 分", days_before: 14, daily: true };
    expect((await p.run("propose_contest_routine", input)).isError).toBe(false);
    expect((await p.run("propose_contest_routine", input)).isError).toBe(true);
    const dup = await p.run("propose_contest_routine", { title: "タンニング", days_before: 2 });
    expect(dup.content).toContain("すでに登録");
    expect((p.proposals[0] as RoutineProposal).routine).toEqual({
      id: "id-1",
      title: "ポージング練習 30 分",
      days_before: 14,
      daily: true,
    });
    expect(p.proposals).toHaveLength(1);
  });
});

describe("changing a contest", () => {
  it("finds the contest by name, exact before partial, narrowed by date", () => {
    const list = [
      contest({}),
      contest({ id: "c2", name: "東京オープン 2028", date: "2028-05-14" }),
    ];
    expect(findContest(list, "東京オープン").map((c) => c.id)).toEqual(["c1"]);
    expect(findContest(list, "東京").map((c) => c.id)).toEqual(["c1", "c2"]);
    expect(findContest(list, "東京", "2028-05-14").map((c) => c.id)).toEqual(["c2"]);
    expect(findContest(list, "大阪")).toEqual([]);
  });

  it("shows only what changes, before and after", async () => {
    const p = setup();
    const r = await p.run("propose_contest_change", {
      contest: "東京オープン",
      date: "2027-05-23",
      goal: "トップ 6",
      target_weight_kg: 70.04,
      name: "東京オープン",
    });
    expect(r.isError).toBe(false);
    expect(r.content).toContain("カウントダウン");
    expect(p.proposals[0]).toEqual({
      id: "id-1",
      kind: "contest_change",
      contest_id: "c1",
      name: "東京オープン",
      date: "2027-05-16",
      before: { date: "2027-05-16", goal: null, target_weight_kg: null },
      changes: { date: "2027-05-23", goal: "トップ 6", target_weight_kg: 70 },
    });
  });

  it("takes a result only once the day has come", async () => {
    const p = setup();
    const early = await p.run("propose_contest_change", {
      contest: "東京オープン",
      result: "優勝",
    });
    expect(early.isError).toBe(true);
    expect(early.content).toContain("過ぎてから");
    const done = await p.run("propose_contest_change", {
      contest: "関東選手権",
      result: "5 位",
      stage_weight_kg: 69.8,
    });
    expect(done.isError).toBe(false);
    expect((p.proposals[0] as ContestChangeProposal).changes).toEqual({
      result: "5 位",
      stage_weight_kg: 69.8,
    });
  });

  it("refuses when nothing changes, the contest is unknown, or it would double another", async () => {
    const p = setup();
    const same = await p.run("propose_contest_change", { contest: "関東選手権", goal: "予選通過" });
    expect(same.content).toContain("同じ");
    const none = await p.run("propose_contest_change", { contest: "大阪", goal: "x" });
    expect(none.content).toContain("東京オープン（2027-05-16）");
    const twin = await p.run("propose_contest_change", {
      contest: "関東選手権",
      name: "東京オープン",
      date: "2027-05-16",
    });
    expect(twin.content).toContain("すでに登録");
    const bad = await p.run("propose_contest_change", {
      contest: "関東選手権",
      date: "1990-01-01",
    });
    expect(bad.isError).toBe(true);
    expect(p.proposals).toHaveLength(0);
  });

  it("asks which contest when the name fits several", async () => {
    const p = setup({
      contestList: async () => [
        contest({}),
        contest({ id: "c2", name: "東京オープン 2028", date: "2028-05-14" }),
      ],
    });
    const r = await p.run("propose_contest_change", { contest: "東京", goal: "x" });
    expect(r.isError).toBe(true);
    expect(r.content).toContain("contest_date");
  });
});
