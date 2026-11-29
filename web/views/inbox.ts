import { tasksApi, type Task } from "../api.ts";
import { taskRow } from "../components/task-row.ts";
import { h, mount, toast } from "../dom.ts";
import { refresh, store } from "../state.ts";

export async function renderInbox(root: HTMLElement): Promise<void> {
  const tasks = (await tasksApi.list({ status: "inbox" })).filter((task) => !task.parentId);
  mount(
    root,
    h("header", { class: "page" }, h("h1", {}, "Inbox"), h("span", { class: "muted" }, `${tasks.length} to sort`)),
    tasks.length === 0
      ? h("div", { class: "card" }, h("div", { class: "empty" }, "Inbox is clear."))
      : h("div", { class: "card" }, tasks.map((task) => taskRow(task, { extra: sortButtons(task) }))),
  );
}

function sortButtons(task: Task): HTMLElement {
  return h(
    "div",
    { class: "sort-row", onclick: (event: Event) => event.stopPropagation() },
    store.themes.map((theme) =>
      h(
        "button",
        {
          type: "button",
          class: "chip",
          onclick: async () => {
            try {
              await tasksApi.update(task.id, { themeId: theme.id });
              toast(`Moved to ${theme.name}`);
              await refresh();
            } catch (error) {
              toast((error as Error).message, "error");
            }
          },
        },
        h("span", { class: "dot", style: `background:${theme.color}` }),
        theme.name,
      ),
    ),
  );
}
