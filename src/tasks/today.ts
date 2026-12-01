import { currentMonthlyOccurrence, weekdays, type Recurrence } from "../recurrence/recurrence.ts";
import { addDays } from "./dates.ts";
import { isRepeating, type Task } from "./tasks.ts";

export type TodayTask = Pick<
  Task,
  "id" | "parentId" | "status" | "urgent" | "deadline" | "recurrence" | "pinnedOn" | "notBefore" | "createdAt" | "progress" | "lastDoneOn"
>;

export function todayList<T extends TodayTask>(tasks: T[], today: string): (T & { dueOn?: string })[] {
  return tasks
    .filter((task) => !task.parentId && (task.status === "open" || task.status === "inbox"))
    .flatMap((task) => {
      const dueOn = dueDate(task, today);
      const pinned = task.pinnedOn === today && !doneToday(task, today);
      const snoozed = task.notBefore !== undefined && task.notBefore > today;
      if (pinned || (dueOn !== undefined && !snoozed)) return [{ ...task, dueOn }];
      return [];
    })
    .sort(compareToday);
}

export function dueDate(task: TodayTask, today: string): string | undefined {
  if (!isRepeating(task)) return task.deadline !== undefined && task.deadline <= today ? task.deadline : undefined;
  if (doneToday(task, today)) return undefined;
  return recurringDue(task, task.recurrence!, today);
}

const UNIT_DAYS = { day: 1, week: 7, month: 30 };

function recurringDue(task: TodayTask, recurrence: Recurrence, today: string): string | undefined {
  switch (recurrence.kind) {
    case "count":
      return (task.progress?.done ?? 0) < recurrence.times ? today : undefined;
    case "weekdays":
      return recurrence.days.includes(weekdayOf(today)) ? today : undefined;
    case "every": {
      if (!task.lastDoneOn) return today;
      const next = addDays(task.lastDoneOn, recurrence.interval * UNIT_DAYS[recurrence.unit]);
      return next <= today ? next : undefined;
    }
    case "monthly": {
      const occurrence = currentMonthlyOccurrence(recurrence, today);
      if (occurrence < task.createdAt.slice(0, 10)) return undefined;
      if (task.lastDoneOn && task.lastDoneOn >= occurrence) return undefined;
      return occurrence;
    }
    case "unparsed":
      return undefined;
  }
}

function doneToday(task: TodayTask, today: string): boolean {
  return task.lastDoneOn === today;
}

function weekdayOf(day: string): (typeof weekdays)[number] {
  return weekdays[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7]!;
}

function compareToday(a: TodayTask & { dueOn?: string }, b: TodayTask & { dueOn?: string }): number {
  if (a.urgent !== b.urgent) return a.urgent ? -1 : 1;
  const dueOrder = (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999");
  if (dueOrder !== 0) return dueOrder;
  return a.createdAt.localeCompare(b.createdAt);
}
