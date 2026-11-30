import { addDays } from "./dates.ts";
import type { Priority } from "./tasks.ts";

export type UrgentTask = {
  id: string;
  parentId?: string;
  themeId?: string;
  essential: boolean;
  priority: Priority;
  deadline?: string;
  notBefore?: string;
  createdAt: string;
};

export type UrgentBucketKey = "overdue_today" | "essential" | "upcoming" | "high_priority";

export type UrgentGroup<T> = {
  key: UrgentBucketKey;
  label: string;
  tasks: T[];
};

export type ThemeUrgentGroup<T> = {
  themeId: string;
  themeName: string;
  themeColor: string;
  tasks: T[];
};

export type ThemeRef = { id: string; name: string; color: string };

export const UPCOMING_WINDOW_DAYS = 14;

const BUCKETS: { key: UrgentBucketKey; label: string }[] = [
  { key: "overdue_today", label: "Overdue & Today" },
  { key: "essential", label: "Essentials" },
  { key: "upcoming", label: "Upcoming deadlines" },
  { key: "high_priority", label: "High priority" },
];

export function groupByUrgency<T extends UrgentTask>(
  tasks: T[],
  today: string,
  options: { themeId?: string; horizonDays?: number } = {},
): UrgentGroup<T>[] {
  return urgentBuckets(tasks, today, options).filter((group) => group.tasks.length > 0);
}

export function urgentBuckets<T extends UrgentTask>(
  tasks: T[],
  today: string,
  options: { themeId?: string; horizonDays?: number } = {},
): UrgentGroup<T>[] {
  const horizon = addDays(today, options.horizonDays ?? UPCOMING_WINDOW_DAYS);
  const buckets = new Map<UrgentBucketKey, T[]>(BUCKETS.map((bucket) => [bucket.key, []]));
  for (const task of eligible(tasks, today, options.themeId)) {
    const key = bucketKey(task, today, horizon);
    if (key) buckets.get(key)!.push(task);
  }
  return BUCKETS.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    tasks: buckets.get(bucket.key)!.sort(compareUrgent),
  }));
}

export function groupUrgentByTheme<T extends UrgentTask>(
  tasks: T[],
  themes: ThemeRef[],
  today: string,
  options: { themeId?: string; horizonDays?: number } = {},
): ThemeUrgentGroup<T>[] {
  const horizon = addDays(today, options.horizonDays ?? UPCOMING_WINDOW_DAYS);
  const byTheme = new Map<string, { task: T; rank: number }[]>();
  for (const task of eligible(tasks, today, options.themeId)) {
    const key = bucketKey(task, today, horizon);
    if (!key || !task.themeId) continue;
    const rank = BUCKETS.findIndex((b) => b.key === key);
    const list = byTheme.get(task.themeId) ?? [];
    list.push({ task, rank });
    byTheme.set(task.themeId, list);
  }
  return themes
    .filter((theme) => byTheme.has(theme.id))
    .map((theme) => ({
      themeId: theme.id,
      themeName: theme.name,
      themeColor: theme.color,
      tasks: byTheme
        .get(theme.id)!
        .sort((a, b) => a.rank - b.rank || compareUrgent(a.task, b.task))
        .map((entry) => entry.task),
    }));
}

export function urgentCountsByTheme<T extends UrgentTask>(
  tasks: T[],
  today: string,
  horizonDays = UPCOMING_WINDOW_DAYS,
): Map<string, number> {
  const horizon = addDays(today, horizonDays);
  const counts = new Map<string, number>();
  for (const task of eligible(tasks, today)) {
    if (!task.themeId || !bucketKey(task, today, horizon)) continue;
    counts.set(task.themeId, (counts.get(task.themeId) ?? 0) + 1);
  }
  return counts;
}

function eligible<T extends UrgentTask>(tasks: T[], today: string, themeId?: string): T[] {
  return tasks.filter(
    (task) =>
      !task.parentId &&
      (!task.notBefore || task.notBefore <= today) &&
      (!themeId || task.themeId === themeId),
  );
}

function bucketKey(task: UrgentTask, today: string, horizon: string): UrgentBucketKey | undefined {
  if (task.deadline !== undefined && task.deadline <= today) return "overdue_today";
  if (task.essential) return "essential";
  if (task.deadline !== undefined && task.deadline <= horizon) return "upcoming";
  if (task.priority === "high") return "high_priority";
  return undefined;
}

function compareUrgent(a: UrgentTask, b: UrgentTask): number {
  const deadlineOrder = (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999");
  if (deadlineOrder !== 0) return deadlineOrder;
  if (a.essential !== b.essential) return a.essential ? -1 : 1;
  const priorityOrder = priorityRank(a.priority) - priorityRank(b.priority);
  if (priorityOrder !== 0) return priorityOrder;
  return a.createdAt.localeCompare(b.createdAt);
}

function priorityRank(priority: Priority): number {
  if (priority === "high") return 0;
  if (priority === "normal") return 1;
  return 2;
}
