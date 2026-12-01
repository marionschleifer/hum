import { describe, expect, it } from "bun:test";
import { testCtx } from "../../test/helpers.ts";
import { completeTask, createTask, listTasks } from "./tasks.ts";
import { dueDate, todayList, type TodayTask } from "./today.ts";

const today = "2026-12-01";

function task(id: string, overrides: Partial<TodayTask> = {}): TodayTask {
  return { id, status: "open", urgent: false, createdAt: "2026-10-01T10:00:00Z", ...overrides };
}

function ids(tasks: TodayTask[], day = today): string[] {
  return todayList(tasks, day).map((t) => t.id);
}

describe("todayList", () => {
  it("shows tasks due today or overdue, not later ones or ones without a date", () => {
    const tasks = [
      task("later", { deadline: "2026-12-02" }),
      task("no-date"),
      task("today", { deadline: today }),
      task("overdue", { deadline: "2026-11-20" }),
    ];
    expect(ids(tasks)).toEqual(["overdue", "today"]);
  });

  it("puts urgent tasks first, then by due date, then oldest first", () => {
    const tasks = [
      task("today-old", { deadline: today, createdAt: "2026-09-01T10:00:00Z" }),
      task("today-new", { deadline: today, createdAt: "2026-11-01T10:00:00Z" }),
      task("overdue", { deadline: "2026-11-20" }),
      task("urgent-today", { deadline: today, urgent: true }),
    ];
    expect(ids(tasks)).toEqual(["urgent-today", "overdue", "today-old", "today-new"]);
  });

  it("never shows urgent tasks just for being urgent", () => {
    expect(ids([task("urgent", { urgent: true })])).toEqual([]);
  });

  it("shows tasks pinned for today, and only on that day", () => {
    const tasks = [task("pinned", { pinnedOn: today }), task("stale", { pinnedOn: "2026-11-30" })];
    expect(ids(tasks)).toEqual(["pinned"]);
    expect(todayList(tasks, today)[0]?.dueOn).toBeUndefined();
  });

  it("includes inbox tasks and skips subtasks, finished tasks and snoozed tasks", () => {
    const tasks = [
      task("inbox", { status: "inbox", deadline: today }),
      task("sub", { parentId: "inbox", deadline: today }),
      task("done", { status: "done", deadline: today }),
      task("dropped", { status: "dropped", deadline: today }),
      task("snoozed", { deadline: today, notBefore: "2026-12-03" }),
      task("snoozed-but-pinned", { notBefore: "2026-12-03", pinnedOn: today }),
    ];
    expect(ids(tasks)).toEqual(["inbox", "snoozed-but-pinned"]);
  });

  it("annotates each task with the date it fell due", () => {
    expect(todayList([task("overdue", { deadline: "2026-11-20" })], today)[0]?.dueOn).toBe("2026-11-20");
  });
});

describe("dueDate for repeating tasks", () => {
  const firstWorkday = { kind: "monthly", workday: 1 } as const;

  it("puts a first-working-day task on that day and keeps it as overdue until done", () => {
    const monthly = task("monthly", { recurrence: firstWorkday });
    expect(dueDate(monthly, "2026-12-01")).toBe("2026-12-01");
    expect(dueDate(monthly, "2026-12-03")).toBe("2026-12-01");
    expect(dueDate({ ...monthly, lastDoneOn: "2026-12-02" }, "2026-12-03")).toBeUndefined();
    expect(dueDate({ ...monthly, lastDoneOn: "2026-12-02" }, "2027-01-01")).toBe("2027-01-01");
  });

  it("does not ask for an occurrence from before the task existed", () => {
    expect(dueDate(task("new", { recurrence: firstWorkday, createdAt: "2026-12-02T09:00:00Z" }), "2026-12-15")).toBeUndefined();
  });

  it("shows fixed-weekday tasks on their days until done that day", () => {
    const weekly = task("weekly", { recurrence: { kind: "weekdays", days: ["tue", "fri"] } });
    expect(dueDate(weekly, "2026-12-01")).toBe("2026-12-01");
    expect(dueDate(weekly, "2026-12-02")).toBeUndefined();
    expect(dueDate({ ...weekly, lastDoneOn: "2026-12-01" }, "2026-12-01")).toBeUndefined();
  });

  it("shows count tasks every day until the count for the period is met", () => {
    const twice = task("twice", { recurrence: { kind: "count", times: 2, per: "week" } });
    const progress = (done: number) => ({ done, target: 2, periodStart: "2026-11-30" });
    expect(dueDate({ ...twice, progress: progress(1), lastDoneOn: "2026-11-30" }, today)).toBe(today);
    expect(dueDate({ ...twice, progress: progress(1), lastDoneOn: today }, today)).toBeUndefined();
    expect(dueDate({ ...twice, progress: progress(2), lastDoneOn: "2026-11-30" }, today)).toBeUndefined();
  });

  it("shows interval tasks once the interval has passed", () => {
    const fortnightly = task("fortnightly", { recurrence: { kind: "every", interval: 2, unit: "week" } });
    expect(dueDate(fortnightly, today)).toBe(today);
    expect(dueDate({ ...fortnightly, lastDoneOn: "2026-11-24" }, today)).toBeUndefined();
    expect(dueDate({ ...fortnightly, lastDoneOn: "2026-11-10" }, today)).toBe("2026-11-24");
  });

  it("ignores the deadline of a repeating task and never shows unclear rules", () => {
    expect(dueDate(task("r", { recurrence: firstWorkday, deadline: "2026-11-01", lastDoneOn: "2026-12-01" }), today)).toBeUndefined();
    expect(dueDate(task("u", { recurrence: { kind: "unparsed", text: "every other moon" } }), today)).toBeUndefined();
  });
});

describe("todayList with stored tasks", () => {
  it("drops a monthly task from today once it is completed", () => {
    const ctx = testCtx("2026-11-15T08:00:00.000Z");
    const created = createTask(ctx, { title: "Monthly close", themeId: "accounto", recurrence: { kind: "monthly", workday: 1 }, source: "cli" });
    const open = () => todayList(listTasks(ctx, { status: ["open", "inbox"] }, today), today).map((t) => t.title);
    expect(open()).toEqual(["Monthly close"]);
    completeTask(ctx, created.id, today);
    expect(open()).toEqual([]);
  });
});
