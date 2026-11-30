import { describe, expect, it } from "bun:test";
import { groupByUrgency, groupUrgentByTheme, urgentBuckets, urgentCountsByTheme, type UrgentTask } from "./urgent.ts";

const today = "2026-11-29";

function task(id: string, overrides: Partial<UrgentTask> = {}): UrgentTask {
  return {
    id,
    themeId: "personal",
    essential: false,
    priority: "normal",
    createdAt: "2026-11-01T10:00:00Z",
    ...overrides,
  };
}

describe("groupByUrgency", () => {
  it("groups tasks in order: overdue + today, essentials, upcoming deadlines, high priority", () => {
    const tasks = [
      task("normal-none"),
      task("far-deadline", { deadline: "2026-12-30" }),
      task("high-none", { priority: "high" }),
      task("upcoming-late", { deadline: "2026-12-10" }),
      task("upcoming-soon", { deadline: "2026-12-01" }),
      task("essential-normal", { essential: true }),
      task("essential-high", { essential: true, priority: "high" }),
      task("due-today", { deadline: today }),
      task("overdue", { deadline: "2026-11-25" }),
      task("essential-overdue", { essential: true, deadline: "2026-11-25" }),
      task("snoozed", { essential: true, notBefore: "2026-12-02" }),
      task("subtask", { parentId: "due-today", deadline: today }),
    ];

    const groups = groupByUrgency(tasks, today);
    expect(groups.map((g) => [g.label, g.tasks.map((t) => t.id)])).toEqual([
      ["Overdue & Today", ["essential-overdue", "overdue", "due-today"]],
      ["Essentials", ["essential-high", "essential-normal"]],
      ["Upcoming deadlines", ["upcoming-soon", "upcoming-late"]],
      ["High priority", ["high-none"]],
    ]);
  });

  it("filters by theme when requested", () => {
    const tasks = [
      task("a", { themeId: "cb", deadline: today }),
      task("b", { themeId: "personal", priority: "high" }),
    ];
    const groups = groupByUrgency(tasks, today, { themeId: "cb" });
    expect(groups.map((g) => [g.key, g.tasks.map((t) => t.id)])).toEqual([["overdue_today", ["a"]]]);
  });
});

describe("groupUrgentByTheme", () => {
  it("groups urgent tasks per theme in urgency order and skips themes with none", () => {
    const themes = [
      { id: "cb", name: "Code Blossom", color: "#d9468f" },
      { id: "personal", name: "Personal", color: "#2a9d8f" },
      { id: "empty", name: "Empty", color: "#888" },
    ];
    const tasks = [
      task("cb-high", { themeId: "cb", priority: "high" }),
      task("cb-today", { themeId: "cb", deadline: today }),
      task("cb-essential", { themeId: "cb", essential: true }),
      task("cb-upcoming", { themeId: "cb", deadline: "2026-12-03" }),
      task("cb-normal", { themeId: "cb" }),
      task("p-high", { themeId: "personal", priority: "high" }),
    ];

    const groups = groupUrgentByTheme(tasks, themes, today);
    expect(groups.map((g) => [g.themeId, g.tasks.map((t) => t.id)])).toEqual([
      ["cb", ["cb-today", "cb-essential", "cb-upcoming", "cb-high"]],
      ["personal", ["p-high"]],
    ]);
    expect(Object.fromEntries(urgentCountsByTheme(tasks, today))).toEqual({ cb: 4, personal: 1 });
  });
});

describe("urgentBuckets", () => {
  it("returns every bucket in urgency order, including empty ones", () => {
    const tasks = [task("essential", { essential: true }), task("due-today", { deadline: today })];

    const buckets = urgentBuckets(tasks, today);
    expect(buckets.map((b) => [b.key, b.tasks.map((t) => t.id)])).toEqual([
      ["overdue_today", ["due-today"]],
      ["essential", ["essential"]],
      ["upcoming", []],
      ["high_priority", []],
    ]);
  });

  it("applies the theme filter", () => {
    const tasks = [task("mine", { essential: true }), task("other", { essential: true, themeId: "work" })];

    const essentials = urgentBuckets(tasks, today, { themeId: "work" }).find((b) => b.key === "essential")!;
    expect(essentials.tasks.map((t) => t.id)).toEqual(["other"]);
  });
});
