import type { Task } from "./tasks.ts";

export type DailyUpdateTask = Pick<Task, "id" | "title" | "parentId" | "themeId"> & { parentTitle?: string };
export type DailyUpdateTheme = { id: string; name: string };

export function dailyUpdateText(tasks: DailyUpdateTask[], themes: DailyUpdateTheme[], themeId?: string): string {
  const shown = themeId ? tasks.filter((task) => task.themeId === themeId) : tasks;
  const groups = groupByTheme(shown, themes);
  if (groups.length === 1) return bulletLines(groups[0]!.tasks).join("\n");
  return groups.map((group) => [group.name, ...bulletLines(group.tasks)].join("\n")).join("\n\n");
}

export function dailyUpdateThemes(tasks: DailyUpdateTask[], themes: DailyUpdateTheme[]): DailyUpdateTheme[] {
  return themes.filter((theme) => tasks.some((task) => task.themeId === theme.id));
}

function groupByTheme(tasks: DailyUpdateTask[], themes: DailyUpdateTheme[]): { name: string; tasks: DailyUpdateTask[] }[] {
  const groups = dailyUpdateThemes(tasks, themes).map((theme) => ({
    name: theme.name,
    tasks: tasks.filter((task) => task.themeId === theme.id),
  }));
  const known = new Set(themes.map((theme) => theme.id));
  const unsorted = tasks.filter((task) => !task.themeId || !known.has(task.themeId));
  return unsorted.length > 0 ? [...groups, { name: "Other", tasks: unsorted }] : groups;
}

function bulletLines(tasks: DailyUpdateTask[]): string[] {
  const ids = new Set(tasks.map((task) => task.id));
  return tasks.flatMap((task) => {
    if (task.parentId && ids.has(task.parentId)) return [];
    const title = task.parentTitle ? `${task.parentTitle}: ${task.title}` : task.title;
    const subtasks = tasks.filter((sub) => sub.parentId === task.id).map((sub) => `    ◦ ${sub.title}`);
    return [`• ${title}`, ...subtasks];
  });
}
