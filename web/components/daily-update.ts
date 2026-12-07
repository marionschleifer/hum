import { dailyUpdateText, dailyUpdateThemes } from "../../src/tasks/daily-update.ts";
import { tasksApi } from "../api.ts";
import { h, mount, toast } from "../dom.ts";
import { store } from "../state.ts";
import { openSheet } from "./sheet.ts";

export async function openDailyUpdate(preferredTheme?: string): Promise<void> {
  const tasks = await tasksApi.doneToday().catch((error: Error) => toast(error.message, "error"));
  if (!tasks) return;
  const themes = dailyUpdateThemes(tasks, store.themes);
  let selected = themes.some((theme) => theme.id === preferredTheme) ? preferredTheme : undefined;

  openSheet("Daily update", (close) => {
    const body = h("div", { class: "sheet-body daily-update" });
    const render = () => {
      const text = dailyUpdateText(tasks, store.themes, selected);
      const count = selected ? tasks.filter((task) => task.themeId === selected).length : tasks.length;
      const chip = (themeId: string | undefined, label: string) =>
        h(
          "button",
          {
            type: "button",
            class: `chip ${selected === themeId ? "selected" : ""}`,
            "aria-pressed": selected === themeId ? "true" : "false",
            onclick: () => {
              selected = themeId;
              render();
            },
          },
          label,
        );
      mount(
        body,
        h("h2", {}, "Done today"),
        themes.length > 1
          ? h(
              "div",
              { class: "filter-row", role: "group", "aria-label": "Filter by theme" },
              chip(undefined, "All"),
              themes.map((theme) => chip(theme.id, theme.name)),
            )
          : undefined,
        tasks.length === 0
          ? h("div", { class: "card empty" }, "NOTHING COMPLETED YET TODAY.")
          : h("pre", { class: "card daily-update-text" }, text),
        h(
          "div",
          { class: "daily-update-actions" },
          h("button", { type: "button", class: "btn", onclick: close }, "Close"),
          tasks.length === 0
            ? undefined
            : h("button", { type: "button", class: "btn primary", onclick: () => copy(text, count) }, "Copy"),
        ),
      );
    };
    render();
    return body;
  });
}

async function copy(text: string, count: number): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copied ${count} ${count === 1 ? "task" : "tasks"}`);
  } catch {
    toast("Could not copy. Select the text and copy it by hand.", "error");
  }
}
