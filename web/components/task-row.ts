import { describeRecurrence } from "../../src/recurrence/recurrence.ts";
import { tasksApi, type Task } from "../api.ts";
import { formatDay, h, toast, today } from "../dom.ts";
import { projectById, refresh, themeById } from "../state.ts";
import { openTaskSheet } from "./task-sheet.ts";

const BUILTIN_SOURCES = new Set(["manual", "quick_add", "voice", "shortcut", "cli", "todoist"]);

type RowOptions = {
  sub?: boolean;
  showTheme?: boolean;
  extra?: Node;
  done?: boolean;
  hideMeta?: boolean;
  on?: string;
};

export function taskList(tasks: Task[], options: { showTheme?: boolean; empty?: string } = {}): HTMLElement {
  const topLevel = tasks.filter((task) => !task.parentId || !tasks.some((t) => t.id === task.parentId));
  if (topLevel.length === 0) return h("div", { class: "card" }, h("div", { class: "empty" }, options.empty ?? "Nothing here."));
  return h(
    "div",
    { class: "card" },
    topLevel.flatMap((task) => [
      taskRow(task, { showTheme: options.showTheme }),
      ...tasks.filter((t) => t.parentId === task.id).map((sub) => taskRow(sub, { sub: true })),
    ]),
  );
}

export function taskRow(task: Task, options: RowOptions = {}): HTMLElement {
  const finished = options.done ?? task.status === "done";
  const checkbox = h("input", {
    type: "checkbox",
    class: "check",
    checked: finished,
    "aria-label": finished ? `Reopen ${task.title}` : `Complete ${task.title}`,
    onclick: (event: Event) => event.stopPropagation(),
    onchange: async () => {
      try {
        const updated = finished ? await tasksApi.reopen(task.id, options.on) : await tasksApi.complete(task.id, options.on);
        if (updated.progress) toast(`${updated.title}: ${updated.progress.done} of ${updated.progress.target} done`);
        await refresh();
      } catch (error) {
        toast((error as Error).message, "error");
      }
    },
  });
  return h(
    "div",
    {
      class: `task ${options.sub ? "sub" : ""} ${finished ? "done" : ""}`,
      onclick: () => openTaskSheet(task.id),
    },
    checkbox,
    h("div", { class: "body" }, h("div", { class: "title" }, task.title, repeatSign(task)), options.hideMeta ? undefined : meta(task, options), options.extra),
    pinButton(task, options, finished),
    task.url
      ? h(
          "a",
          {
            class: "task-link",
            href: task.url,
            target: "_blank",
            rel: "noopener noreferrer",
            "aria-label": `Open link for ${task.title}`,
            onclick: (event: Event) => event.stopPropagation(),
          },
          "Open ↗",
        )
      : undefined,
  );
}

function pinButton(task: Task, options: RowOptions, finished: boolean): HTMLElement | undefined {
  if (options.sub || task.parentId || finished || task.status === "dropped") return undefined;
  if (task.dueOn !== undefined || (!task.recurrence && task.deadline !== undefined && task.deadline <= today())) return undefined;
  const pinned = task.pinnedOn === today();
  return h(
    "button",
    {
      type: "button",
      class: `task-link ${pinned ? "pinned" : ""}`,
      "aria-pressed": pinned ? "true" : "false",
      "aria-label": pinned ? `Remove ${task.title} from today` : `Do ${task.title} today`,
      onclick: async (event: Event) => {
        event.stopPropagation();
        try {
          await tasksApi.update(task.id, { pinnedOn: pinned ? "" : today() });
          await refresh();
        } catch (error) {
          toast((error as Error).message, "error");
        }
      },
    },
    pinned ? "✓ Today" : "+ Today",
  );
}

function repeatSign(task: Task): HTMLElement | undefined {
  if (!task.recurrence) return undefined;
  const label = `Repeats: ${describeRecurrence(task.recurrence)}`;
  return h("span", { class: "repeat-sign", title: label, "aria-label": label, role: "img" }, "↻");
}

function meta(task: Task, options: RowOptions): HTMLElement | undefined {
  const theme = themeById(task.themeId);
  const due = task.dueOn ?? task.deadline;
  const parts = [
    options.showTheme && theme ? h("span", { class: "chip" }, h("span", { class: "dot", style: `background:${theme.color}` }), theme.name) : undefined,
    options.showTheme && task.projectId ? h("span", {}, projectById(task.projectId)?.name ?? "") : undefined,
    !BUILTIN_SOURCES.has(task.source) ? h("span", { class: "chip" }, task.source) : undefined,
    task.urgent ? h("span", { class: "chip urgent" }, "Urgent") : undefined,
    due ? h("span", { class: due < today() ? "overdue" : undefined }, `Due ${formatDay(due)}`) : undefined,
    task.notBefore && task.notBefore > today() ? h("span", {}, `Snoozed until ${formatDay(task.notBefore)}`) : undefined,
    task.size ? h("span", {}, task.sizeConfirmed ? task.size : `${task.size}?`) : undefined,
    task.recurrence ? h("span", {}, describeRecurrence(task.recurrence)) : undefined,
    task.progress ? h("span", {}, `${task.progress.done}/${task.progress.target} this ${task.recurrence?.kind === "count" ? task.recurrence.per : "period"}`) : undefined,
  ].filter((part) => part !== undefined);
  return parts.length ? h("div", { class: "meta" }, parts) : undefined;
}
