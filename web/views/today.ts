import { tasksApi, type Task } from "../api.ts";
import { openDailyUpdate } from "../components/daily-update.ts";
import { taskList } from "../components/task-row.ts";
import { h, mount } from "../dom.ts";
import { store } from "../state.ts";

let selectedTheme: string | undefined;

export async function renderToday(root: HTMLElement): Promise<void> {
  const tasks = await tasksApi.today();
  const topLevel = tasks.filter((task) => !task.parentId);
  const counts = countByTheme(topLevel);
  if (selectedTheme && !counts.has(selectedTheme)) selectedTheme = undefined;
  const shown = selectedTheme ? tasks.filter((task) => task.themeId === selectedTheme) : tasks;

  const selectTheme = (themeId: string | undefined) => () => {
    selectedTheme = themeId;
    void renderToday(root);
  };

  mount(
    root,
    h(
      "div",
      { class: "telemetry" },
      h("span", { class: "telemetry-brand" }, h("span", { class: "beacon" }), "OVERDRIVE // MISSION CONTROL"),
      h("span", {}, `${pad(topLevel.length)} TODAY`),
    ),
    h(
      "header",
      { class: "page" },
      h("h1", {}, "Today"),
      h(
        "div",
        { class: "page-actions" },
        h("span", { class: "muted" }, new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })),
        h("button", { type: "button", class: "btn small", onclick: () => openDailyUpdate(selectedTheme) }, "Daily update"),
      ),
    ),
    themeFilter(counts, topLevel.length, selectTheme),
    topLevel.length === 0 ? emptyToday() : taskList(shown, { showTheme: selectedTheme === undefined }),
  );
}

function countByTheme(tasks: Task[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    if (task.themeId) counts.set(task.themeId, (counts.get(task.themeId) ?? 0) + 1);
  }
  return counts;
}

function themeFilter(
  counts: Map<string, number>,
  total: number,
  onSelect: (themeId: string | undefined) => () => void,
): HTMLElement | undefined {
  const activeThemes = store.themes.filter((theme) => (counts.get(theme.id) ?? 0) > 0);
  if (activeThemes.length <= 1) return undefined;
  const chip = (themeId: string | undefined, ...label: (Node | string)[]) =>
    h(
      "button",
      {
        type: "button",
        class: `chip ${selectedTheme === themeId ? "selected" : ""}`,
        "aria-pressed": selectedTheme === themeId ? "true" : "false",
        onclick: onSelect(themeId),
      },
      ...label,
    );
  return h(
    "div",
    { class: "filter-row", role: "group", "aria-label": "Filter by theme" },
    chip(undefined, `All (${total})`),
    activeThemes.map((theme) =>
      chip(theme.id, h("span", { class: "dot", style: `background:${theme.color}` }), `${theme.name} (${counts.get(theme.id)})`),
    ),
  );
}

function emptyToday(): HTMLElement {
  return h(
    "div",
    { class: "card empty" },
    "NOTHING FOR TODAY. ",
    h("a", { href: "#/tasks", style: "color:inherit" }, "BROWSE ALL TASKS"),
  );
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
