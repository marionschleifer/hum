import type { ImportPreview, ImportSummary, ImportTarget } from "../../src/import/todoist.ts";
import { api, type Theme } from "../api.ts";
import { h, mount, toast } from "../dom.ts";
import { registerPasskey } from "../passkey.ts";
import { refresh, store } from "../state.ts";

type ApiToken = { id: string; label: string; createdAt: string; lastUsedAt?: string };

export async function renderSettings(root: HTMLElement): Promise<void> {
  const [passkeys, tokens] = await Promise.all([
    api<{ id: string; label: string; createdAt: string }[]>("GET", "/api/passkeys"),
    api<ApiToken[]>("GET", "/api/tokens"),
  ]);
  mount(
    root,
    h("header", { class: "page" }, h("h1", {}, "Settings")),
    h("h2", {}, "Themes"),
    themesSection(),
    h("h2", {}, "API tokens & integrations"),
    tokensSection(tokens),
    h("h2", {}, "Passkeys"),
    h(
      "div",
      { class: "card panel" },
      passkeys.map((p) => h("div", {}, `${p.label} `, h("span", { class: "muted" }, `added ${p.createdAt.slice(0, 10)}`))),
      h(
        "button",
        {
          class: "btn small",
          style: "margin-top:10px",
          onclick: async () => {
            try {
              await registerPasskey(prompt("Name for this passkey", "Mac") ?? "Passkey");
              toast("Passkey added");
              await refresh();
            } catch (error) {
              toast((error as Error).message, "error");
            }
          },
        },
        "Add a passkey",
      ),
    ),
    h("h2", {}, "Todoist"),
    todoistSection(),
    h("h2", {}, "More"),
    h(
      "div",
      { class: "row" },
      h("a", { class: "btn", href: "#/archive" }, "Archive"),
      h(
        "button",
        {
          class: "btn",
          onclick: async () => {
            await api("POST", "/api/auth/logout");
            location.reload();
          },
        },
        "Sign out",
      ),
    ),
  );
}

function themesSection(): HTMLElement {
  const name = h("input", { type: "text", placeholder: "New theme", "aria-label": "New theme name" });
  return h(
    "div",
    { class: "card panel", style: "display:grid;gap:10px" },
    store.themes.map(themeRow),
    h(
      "form",
      {
        class: "row",
        style: "flex-wrap:nowrap",
        onsubmit: async (event: Event) => {
          event.preventDefault();
          if (!name.value.trim()) return;
          await api("POST", "/api/themes", { name: name.value, color: "#8a8a8a" });
          await refresh();
        },
      },
      name,
      h("button", { type: "submit", class: "btn" }, "Add"),
    ),
  );
}

function themeRow(theme: Theme): HTMLElement {
  const save = (patch: Record<string, unknown>) => async () => {
    try {
      await api("PATCH", `/api/themes/${theme.id}`, patch);
      await refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    }
  };
  const color = h("input", { type: "color", value: theme.color, "aria-label": `${theme.name} color`, style: "width:44px;height:36px;border:none;background:none" });
  color.addEventListener("change", () => save({ color: color.value })());
  return h(
    "div",
    { class: "row", style: "flex-wrap:nowrap" },
    color,
    h("span", { style: "flex:1" }, theme.name, theme.isAccounto ? h("span", { class: "muted" }, " (scheduling only)") : undefined),
    h(
      "button",
      {
        class: "btn small",
        onclick: () => {
          const next = prompt("Rename theme", theme.name)?.trim();
          if (next && next !== theme.name) void save({ name: next })();
        },
      },
      "Rename",
    ),
    h(
      "button",
      { class: "btn small", onclick: () => confirm(`Archive ${theme.name}? Its tasks stay.`) && save({ archived: true })() },
      "Archive",
    ),
  );
}

function tokensSection(tokens: ApiToken[]): HTMLElement {
  const output = h("div");
  return h(
    "div",
    { class: "card panel" },
    h(
      "p",
      { style: "margin-top:0" },
      "Create one token per app or device: external apps push tasks to PUT /api/external/tasks, the CLI uses /api/cli/capture, and \"Hey Siri, Overdrive\" uses /api/shortcut/capture.",
    ),
    tokens.map((token) =>
      h(
        "div",
        { class: "row", style: "justify-content:space-between" },
        h("span", {}, token.label, h("span", { class: "muted" }, token.lastUsedAt ? ` used ${token.lastUsedAt.slice(0, 10)}` : " never used")),
        h(
          "button",
          {
            class: "btn small danger",
            onclick: async () => {
              if (!confirm(`Revoke ${token.label}?`)) return;
              await api("DELETE", `/api/tokens/${token.id}`);
              await refresh();
            },
          },
          "Revoke",
        ),
      ),
    ),
    h(
      "button",
      {
        class: "btn small",
        style: "margin-top:10px",
        onclick: async () => {
          const label = prompt("Label (for example: code-blossom-social or iPhone Shortcut)", "code-blossom-social")?.trim();
          if (!label) return;
          const { token } = await api<{ token: string }>("POST", "/api/tokens", { label });
          mount(output, tokenGuide(token));
        },
      },
      "Create API token",
    ),
    output,
  );
}

function tokenGuide(token: string): HTMLElement {
  return h(
    "div",
    { style: "margin-top:12px" },
    h("p", {}, "Copy this token now. Overdrive only shows it once."),
    h("div", { class: "secret" }, token),
    h(
      "p",
      { class: "muted", style: "font-size:13px;margin:10px 0 6px" },
      `External apps: send Authorization: Bearer <token> to PUT ${location.origin}/api/external/tasks, POST /api/external/tasks/complete, or POST /api/external/tasks/drop.`,
    ),
    h(
      "details",
      { style: "margin-top:8px" },
      h("summary", { class: "muted" }, "iOS Shortcut setup"),
      h(
        "ol",
        { class: "steps" },
        h("li", {}, "In the Shortcuts app, create a shortcut named \"Overdrive\"."),
        h("li", {}, "Add \"Dictate Text\" (stop listening: after pause)."),
        h("li", {}, `Add "Get Contents of URL": ${location.origin}/api/shortcut/capture, method POST.`),
        h("li", {}, "Headers: Authorization = Bearer followed by a space and the token above."),
        h("li", {}, "Request body JSON: text = Dictated Text, today = Current Date formatted as yyyy-MM-dd."),
        h("li", {}, "Add \"Get Dictionary Value\" for key message, then \"Speak Text\" or \"Show Result\"."),
      ),
    ),
  );
}

function todoistSection(): HTMLElement {
  const container = h("div", { class: "card panel" });
  const start = h(
    "button",
    {
      class: "btn small",
      onclick: async () => {
        try {
          const preview = await api<ImportPreview>("GET", "/api/import/todoist/preview");
          mount(container, importForm(preview, container));
        } catch (error) {
          toast((error as Error).message, "error");
        }
      },
    },
    "Load from Todoist",
  );
  mount(container, h("p", { style: "margin-top:0" }, "One-time import of active tasks, projects, labels and recurrences."), start);
  return container;
}

function importForm(preview: ImportPreview, container: HTMLElement): HTMLElement {
  if (preview.alreadyImported) return h("p", { style: "margin:0" }, "Todoist was already imported.");
  const selects = new Map<string, { select: HTMLSelectElement; project: HTMLInputElement }>();
  const rows = preview.projects.map((project) => {
    const select = h(
      "select",
      { "aria-label": `Where ${project.path} goes` },
      h("option", { value: "inbox" }, "Inbox"),
      h("option", { value: "skip" }, "Skip"),
      store.themes.map((theme) => h("option", { value: `theme:${theme.id}` }, theme.name)),
      store.themes.map((theme) => h("option", { value: `project:${theme.id}` }, `${theme.name}, as a project`)),
    );
    const projectName = h("input", {
      type: "text",
      "aria-label": "Project name",
      value: project.suggestion.kind === "project" ? project.suggestion.projectName : project.name,
    });
    select.value = targetValue(project.suggestion);
    const syncName = () => (projectName.style.display = select.value.startsWith("project:") ? "" : "none");
    select.addEventListener("change", syncName);
    syncName();
    selects.set(project.id, { select, project: projectName });
    return h(
      "div",
      { class: "field" },
      h("span", {}, `${project.path} (${project.taskCount})`),
      select,
      projectName,
    );
  });
  return h(
    "div",
    {},
    h("p", { style: "margin-top:0" }, `${preview.taskCount} active tasks. Due dates are dropped, deadlines and recurrences kept.`),
    preview.unclearRecurrences.length
      ? h("p", { class: "muted" }, `These repeats land in the inbox for you to fix: ${preview.unclearRecurrences.join(", ")}`)
      : undefined,
    rows,
    h(
      "button",
      {
        class: "btn primary",
        onclick: async () => {
          const mapping: Record<string, ImportTarget> = {};
          for (const [id, { select, project }] of selects) mapping[id] = readTarget(select.value, project.value);
          try {
            const summary = await api<ImportSummary>("POST", "/api/import/todoist", { mapping });
            mount(
              container,
              h("p", { style: "margin:0" }, `Imported ${summary.tasks} tasks and ${summary.subtasks} subtasks. ${summary.inInbox} wait in the inbox.`),
            );
            await refresh();
          } catch (error) {
            toast((error as Error).message, "error");
          }
        },
      },
      "Import",
    ),
  );
}

function targetValue(target: ImportTarget): string {
  if (target.kind === "theme") return `theme:${target.themeId}`;
  if (target.kind === "project") return `project:${target.themeId}`;
  return target.kind;
}

function readTarget(value: string, projectName: string): ImportTarget {
  const [kind, themeId] = value.split(":");
  if (kind === "theme") return { kind: "theme", themeId: themeId! };
  if (kind === "project") return { kind: "project", themeId: themeId!, projectName };
  return { kind: kind === "skip" ? "skip" : "inbox" };
}
