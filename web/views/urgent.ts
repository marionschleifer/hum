import { groupUrgentByTheme, urgentBuckets, urgentCountsByTheme, type UrgentBucketKey } from "../../src/tasks/urgent.ts";
import { tasksApi, type Task } from "../api.ts";
import { taskList } from "../components/task-row.ts";
import { h, mount, today } from "../dom.ts";
import { store } from "../state.ts";

type UrgentViewMode = "urgency" | "theme";

const MODE_KEY = "hum.urgent-view";
const SLIDE_LABELS: Record<UrgentBucketKey, string> = {
  overdue_today: "Today",
  essential: "Essentials",
  upcoming: "Upcoming",
  high_priority: "Priority",
};
const SLIDE_EMPTY: Record<UrgentBucketKey, string> = {
  overdue_today: "Nothing due today.",
  essential: "No essentials right now.",
  upcoming: "No deadlines in the next 14 days.",
  high_priority: "No other high-priority tasks.",
};

let selectedTheme: string | undefined;
let activeSlide = 0;
let slideObserver: ResizeObserver | undefined;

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
  const buckets = urgentBuckets(open, day, { themeId });
  if (buckets.every((bucket) => bucket.tasks.length === 0)) return [emptyUrgent()];
  activeSlide = Math.min(activeSlide, buckets.length - 1);

  const tabs = buckets.map((bucket, index) =>
    h(
      "button",
      {
        type: "button",
        role: "tab",
        class: bucket.key === "overdue_today" && bucket.tasks.length > 0 ? "alert" : undefined,
        "aria-selected": index === activeSlide ? "true" : "false",
        "aria-controls": `slide-${bucket.key}`,
        onclick: () => goTo(index, "smooth"),
      },
      h("span", {}, SLIDE_LABELS[bucket.key]),
      h("span", { class: "slide-tab-count" }, String(bucket.tasks.length)),
    ),
  );
  const panels = buckets.map((bucket) =>
    h(
      "section",
      { class: "slide", id: `slide-${bucket.key}`, role: "tabpanel", "aria-label": bucket.label },
      taskList(withSubtasks(bucket.tasks, open), { showTheme: themeId === undefined, empty: SLIDE_EMPTY[bucket.key] }),
    ),
  );
  const track = h("div", { class: "slide-track" }, panels);

  const fitHeight = () => {
    track.style.height = `${panels[activeSlide]!.offsetHeight}px`;
  };
  const markActive = (index: number) => {
    if (index === activeSlide && track.style.height) return;
    activeSlide = index;
    tabs.forEach((tab, i) => tab.setAttribute("aria-selected", i === index ? "true" : "false"));
    tabs[index]!.scrollIntoView({ block: "nearest", inline: "nearest" });
    fitHeight();
  };
  function goTo(index: number, behavior: ScrollBehavior): void {
    track.scrollTo({ left: index * track.clientWidth, behavior });
    markActive(index);
  }

  track.addEventListener("scroll", () => {
    const index = Math.round(track.scrollLeft / track.clientWidth);
    if (index !== activeSlide && index >= 0 && index < panels.length) markActive(index);
  });
  slideObserver?.disconnect();
  slideObserver = new ResizeObserver(fitHeight);
  panels.forEach((panel) => slideObserver!.observe(panel));
  requestAnimationFrame(() => {
    track.scrollLeft = activeSlide * track.clientWidth;
    fitHeight();
  });

  return [h("div", { class: "slide-tabs", role: "tablist", "aria-label": "Urgency" }, tabs), track];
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
