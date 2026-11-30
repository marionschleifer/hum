import { groupByUrgency, groupUrgentByTheme, urgentCountsByTheme } from "../../src/tasks/urgent.ts";
import { tasksApi, type Task } from "../api.ts";
import { taskList } from "../components/task-row.ts";
import { h, mount, today } from "../dom.ts";
import { store } from "../state.ts";

type UrgentViewMode = "urgency" | "theme";

const MODE_KEY = "hum.urgent-view";
let selectedTheme: string | undefined;

export async function renderUrgent(root: HTMLElement): Promise<void> {
  const open = await tasksApi.list({ status: "open" });
  const day = today();
  const mode = savedMode();
  const counts = urgentCountsByTheme(open, day);
  const totalUrgent = [...counts.values()].reduce((sum, n) => sum + n, 0);
  if (selectedTheme && !counts.has(selectedTheme)) selectedTheme = undefined;

  const switchMode = (next: UrgentViewMode) => () => {
    saveMode(next);
    void renderUrgent(root);
  };
  const selectTheme = (themeId: string | undefined) => () => {
    selectedTheme = themeId;
    void renderUrgent(root);
  };

  mount(
    root,
    h(
      "div",
      { class: "telemetry" },
      h("span", { class: "telemetry-brand" }, h("span", { class: "beacon" }), "OVERDRIVE // MISSION CONTROL"),
      h("span", {}, `${pad(totalUrgent)} ACTIVE`),
    ),
    h(
      "header",
      { class: "page" },
      h("h1", {}, "Urgent"),
      h("span", { class: "muted" }, new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })),
    ),
    h(
      "div",
      { class: "segmented", role: "group", "aria-label": "Group urgent tasks", style: "margin-bottom:12px" },
      h("button", { type: "button", "aria-pressed": mode === "urgency" ? "true" : "false", onclick: switchMode("urgency") }, "By urgency"),
      h("button", { type: "button", "aria-pressed": mode === "theme" ? "true" : "false", onclick: switchMode("theme") }, "By theme"),
    ),
    mode === "urgency" ? themeFilter(counts, totalUrgent, selectTheme) : undefined,
    mode === "urgency" ? byUrgency(open, day, selectedTheme) : byTheme(open, day),
  );
}

function themeFilter(
  counts: Map<string, number>,
  total: number,
  onSelect: (themeId: string | undefined) => () => void,
): HTMLElement | undefined {
  const activeThemes = store.themes.filter((theme) => (counts.get(theme.id) ?? 0) > 0);
  if (activeThemes.length <= 1) return undefined;
  return h(
    "div",
    { class: "filter-row", role: "group", "aria-label": "Filter by theme" },
    h(
      "button",
      {
        type: "button",
        class: `chip ${selectedTheme === undefined ? "selected" : ""}`,
        "aria-pressed": selectedTheme === undefined ? "true" : "false",
        onclick: onSelect(undefined),
      },
      `All (${total})`,
    ),
    activeThemes.map((theme) =>
      h(
        "button",
        {
          type: "button",
          class: `chip ${selectedTheme === theme.id ? "selected" : ""}`,
          "aria-pressed": selectedTheme === theme.id ? "true" : "false",
          onclick: onSelect(theme.id),
        },
        h("span", { class: "dot", style: `background:${theme.color}` }),
        `${theme.name} (${counts.get(theme.id)})`,
      ),
    ),
  );
}

function byUrgency(open: Task[], day: string, themeId: string | undefined): HTMLElement[] {
  const groups = groupByUrgency(open, day, { themeId });
  if (groups.length === 0) return [emptyUrgent()];
  return groups.flatMap((group) => [
    h(
      "h2",
      { class: group.key === "overdue_today" ? "alert" : undefined },
      h("span", {}, group.label),
      h("span", { class: "section-count" }, pad(group.tasks.length)),
    ),
    taskList(withSubtasks(group.tasks, open), { showTheme: themeId === undefined }),
  ]);
}

function byTheme(open: Task[], day: string): HTMLElement[] {
  const groups = groupUrgentByTheme(open, store.themes, day);
  if (groups.length === 0) return [emptyUrgent()];
  return groups.flatMap((group) => [
    h(
      "h2",
      { class: "theme-heading" },
      h("span", { class: "theme-heading-left" }, h("span", { class: "dot", style: `background:${group.themeColor}` }), group.themeName),
      h("span", { class: "section-count" }, pad(group.tasks.length)),
    ),
    taskList(withSubtasks(group.tasks, open), { showTheme: false }),
  ]);
}

function withSubtasks(parents: Task[], all: Task[]): Task[] {
  const parentIds = new Set(parents.map((task) => task.id));
  return [...parents, ...all.filter((task) => task.parentId && parentIds.has(task.parentId))];
}

function emptyUrgent(): HTMLElement {
  return h(
    "div",
    { class: "card empty" },
    "ALL CLEAR. ",
    h("a", { href: "#/tasks", style: "color:inherit" }, "BROWSE ALL TASKS"),
  );
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function savedMode(): UrgentViewMode {
  try {
    return localStorage.getItem(MODE_KEY) === "theme" ? "theme" : "urgency";
  } catch {
    return "urgency";
  }
}

function saveMode(mode: UrgentViewMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {}
}
