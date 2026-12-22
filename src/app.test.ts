import { describe, expect, it } from "bun:test";
import { createFakeAuthenticator } from "../test/fake-authenticator.ts";
import { testCtx } from "../test/helpers.ts";
import { createApp, type AppDeps } from "./app.ts";
import { createTask } from "./tasks/tasks.ts";

const origin = "http://localhost:3000";
const config = { origin, rpId: "localhost", setupToken: "let-me-in" };

function setup(overrides: Partial<AppDeps> = {}) {
  const ctx = testCtx();
  const errors: unknown[] = [];
  const app = createApp({ ctx, config, log: (_m, e) => errors.push(e), ...overrides });
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const init: RequestInit = { method, headers: { ...headers } };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) {
      init.body = JSON.stringify(body);
      (init.headers as Record<string, string>)["content-type"] = "application/json";
    }
    const response = (await app.fetch(new Request(`${origin}${path}`, init)))!;
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : undefined, headers: response.headers };
  };
  return { ctx, app, call, errors };
}

async function loggedIn(overrides: Partial<AppDeps> = {}) {
  const env = setup(overrides);
  const authenticator = await createFakeAuthenticator("localhost", origin);
  const options = await env.call("POST", "/api/auth/register/options", { setupToken: "let-me-in" });
  const credential = await authenticator.register(options.body.challenge);
  const verified = await env.call("POST", "/api/auth/register/verify", { setupToken: "let-me-in", label: "iPhone", credential });
  const cookie = verified.headers.get("set-cookie")!.split(";")[0]!;
  const as = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    env.call(method, path, body, { cookie, ...headers });
  return { ...env, as, authenticator, cookie };
}

describe("auth", () => {
  it("needs the setup token to register the first passkey", async () => {
    const { call } = setup();
    expect((await call("POST", "/api/auth/register/options", {})).status).toBe(401);
    expect((await call("POST", "/api/auth/register/options", { setupToken: "wrong" })).status).toBe(401);
    expect((await call("POST", "/api/auth/register/options", { setupToken: "let-me-in" })).status).toBe(200);
  });

  it("refuses registration when no setup token is configured", async () => {
    const { call } = setup({ config: { origin, rpId: "localhost" } });
    expect((await call("POST", "/api/auth/register/options", { setupToken: "" })).status).toBe(401);
  });

  it("registers, then logs in and out with a passkey", async () => {
    const { call, as, authenticator } = await loggedIn();
    expect((await as("GET", "/api/auth/status")).body).toEqual({ loggedIn: true, hasPasskey: true, origin });
    expect((await as("GET", "/api/passkeys")).body).toMatchObject([{ label: "iPhone" }]);

    const options = await call("POST", "/api/auth/login/options");
    const login = await call("POST", "/api/auth/login/verify", { credential: await authenticator.login(options.body.challenge) });
    expect(login.status).toBe(200);
    const cookie = login.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    const session = cookie.split(";")[0]!;
    expect((await call("GET", "/api/themes", undefined, { cookie: session })).status).toBe(200);

    await call("POST", "/api/auth/logout", undefined, { cookie: session });
    expect((await call("GET", "/api/themes", undefined, { cookie: session })).status).toBe(401);
  });

  it("lets a logged-in Marion add a second passkey without the setup token", async () => {
    const { as } = await loggedIn();
    expect((await as("POST", "/api/auth/register/options", {})).status).toBe(200);
  });

  it("protects data routes", async () => {
    const { call } = setup();
    expect((await call("GET", "/api/tasks")).status).toBe(401);
    expect((await call("POST", "/api/capture", { text: "x" })).status).toBe(401);
  });

  it("blocks cross-origin writes", async () => {
    const { as } = await loggedIn();
    const response = await as("POST", "/api/tasks", { title: "x" }, { origin: "https://evil.example" });
    expect(response.status).toBe(403);
  });
});

describe("themes, projects and tasks", () => {
  it("runs the inbox workflow over HTTP", async () => {
    const { as } = await loggedIn();
    const created = await as("POST", "/api/tasks", { title: "Call Anna", url: "https://example.com/anna" });
    expect(created).toMatchObject({ status: 201, body: { status: "inbox", source: "manual", url: "https://example.com/anna" } });
    const id = created.body.id;

    expect((await as("GET", "/api/tasks?status=inbox")).body.map((t: { id: string }) => t.id)).toEqual([id]);
    const sorted = await as("PATCH", `/api/tasks/${id}`, { themeId: "personal", size: "S" });
    expect(sorted.body).toMatchObject({ status: "open", size: "S", sizeConfirmed: true });

    await as("POST", "/api/tasks", { title: "Bring gift", parentId: id });
    expect((await as("GET", `/api/tasks/${id}`)).body.subtasks.map((t: { title: string }) => t.title)).toEqual(["Bring gift"]);

    expect((await as("POST", `/api/tasks/${id}/complete`, { today: "2026-10-17" })).body.status).toBe("done");
    expect((await as("POST", `/api/tasks/${id}/reopen`)).body.status).toBe("open");
    expect((await as("POST", `/api/tasks/${id}/drop`)).body.status).toBe("dropped");
    expect((await as("POST", `/api/tasks/${id}/restore`)).body.status).toBe("open");
  });

  it("lists what to do today with the subtasks of those tasks", async () => {
    const { as } = await loggedIn();
    const due = await as("POST", "/api/tasks", { title: "Send invoice", themeId: "personal", deadline: "2026-10-16" });
    await as("POST", "/api/tasks", { title: "Attach receipt", parentId: due.body.id });
    const pinned = await as("POST", "/api/tasks", { title: "Water plants", themeId: "personal", pinnedOn: "2026-10-17" });
    await as("POST", "/api/tasks", { title: "Someday", themeId: "personal", urgent: true });
    await as("POST", "/api/tasks", { title: "Monthly close", themeId: "accounto", recurrence: { kind: "monthly", workday: 1 } });

    const titles = async (day: string) => (await as("GET", `/api/today?today=${day}`)).body.map((t: { title: string }) => t.title);
    expect(await titles("2026-10-17")).toEqual(["Send invoice", "Water plants", "Attach receipt"]);
    const today = (await as("GET", "/api/today?today=2026-10-17")).body;
    expect(today[0]).toMatchObject({ dueOn: "2026-10-16" });
    expect(today.find((t: { id: string }) => t.id === pinned.body.id).dueOn).toBeUndefined();
    expect(await titles("2026-11-02")).toEqual(["Send invoice", "Monthly close", "Attach receipt"]);
  });

  it("lists the tasks completed on a day, with the parent of a lone subtask", async () => {
    const { as } = await loggedIn();
    const parent = await as("POST", "/api/tasks", { title: "Launch site", themeId: "code-blossom" });
    const sub = await as("POST", "/api/tasks", { title: "Fix footer", parentId: parent.body.id });
    const done = await as("POST", "/api/tasks", { title: "Send invoice", themeId: "personal" });
    await as("POST", `/api/tasks/${sub.body.id}/complete`, { today: "2026-10-17" });
    await as("POST", `/api/tasks/${done.body.id}/complete`, { today: "2026-10-17" });

    const list = (await as("GET", "/api/done?day=2026-10-17")).body;
    expect(list.map((t: { title: string; parentTitle?: string }) => [t.title, t.parentTitle])).toEqual([
      ["Fix footer", "Launch site"],
      ["Send invoice", undefined],
    ]);
    expect((await as("GET", "/api/done?day=2026-10-18")).body).toEqual([]);
  });

  it("limits the daily update to the configured theme", async () => {
    const { as } = await loggedIn({ config: { ...config, dailyUpdateTheme: "code blossom" } });
    for (const [title, themeId] of [["Plan workshop", "code-blossom"], ["Call Anna", "personal"]]) {
      const task = await as("POST", "/api/tasks", { title, themeId });
      await as("POST", `/api/tasks/${task.body.id}/complete`, { today: "2026-10-17" });
    }
    expect((await as("GET", "/api/done?day=2026-10-17")).body.map((t: { title: string }) => t.title)).toEqual(["Plan workshop"]);
  });

  it("marks tasks from summarized sources with their summary", async () => {
    const { as, ctx } = await loggedIn({ config: { ...config, dailyUpdateSummaries: { "code-blossom-social": "Social media" } } });
    const manual = await as("POST", "/api/tasks", { title: "Plan workshop", themeId: "code-blossom" });
    const social = createTask(ctx, { title: "Answer a question", themeId: "code-blossom", source: "code-blossom-social" });
    for (const id of [manual.body.id, social.id]) await as("POST", `/api/tasks/${id}/complete`, { today: "2026-10-17" });
    const list = (await as("GET", "/api/done?day=2026-10-17")).body;
    expect(list.map((t: { title: string; summary?: string }) => [t.title, t.summary])).toEqual([
      ["Plan workshop", undefined],
      ["Answer a question", "Social media"],
    ]);
  });

  it("says so when the daily update theme does not exist", async () => {
    const { as } = await loggedIn({ config: { ...config, dailyUpdateTheme: "Gone" } });
    const response = await as("GET", "/api/done?day=2026-10-17");
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('No theme named "Gone" for the daily update');
  });

  it("manages themes and projects", async () => {
    const { as } = await loggedIn();
    const theme = await as("POST", "/api/themes", { name: "Garden" });
    expect(theme.status).toBe(201);
    const project = await as("POST", "/api/projects", { themeId: theme.body.id, name: "Beds" });
    expect((await as("GET", `/api/projects?theme=${theme.body.id}`)).body).toEqual([project.body]);
    await as("PATCH", `/api/themes/${theme.body.id}`, { archived: true });
    expect((await as("GET", "/api/themes")).body.map((t: { name: string }) => t.name)).not.toContain("Garden");
    expect((await as("PATCH", `/api/projects/${project.body.id}`, { name: "Raised beds" })).body.name).toBe("Raised beds");
  });

  it("returns clear errors", async () => {
    const { as } = await loggedIn();
    expect(await as("GET", "/api/tasks/nope")).toMatchObject({ status: 404, body: { error: "Task not found" } });
    expect(await as("POST", "/api/tasks", { title: "" })).toMatchObject({ status: 400, body: { error: "Title is required" } });
    expect((await as("GET", "/api/tasks?status=bogus")).status).toBe(400);
    expect((await as("DELETE", "/api/tasks")).status).toBe(405);
  });

  it("hides unexpected errors behind a 500", async () => {
    const { as, errors } = await loggedIn({
      fetchTodoist: async () => {
        throw new Error("Todoist 500: secret details");
      },
    });
    const response = await as("GET", "/api/import/todoist/preview");
    expect(response).toMatchObject({ status: 500, body: { error: "Something went wrong" } });
    expect(errors).toHaveLength(1);
  });
});

describe("capture", () => {
  const structure = async () => [{ title: "Book flights", theme: "Code Blossom", confident: true, subtasks: [] }];

  it("captures text from quick add", async () => {
    const { as } = await loggedIn({ structure });
    const response = await as("POST", "/api/capture", { text: "book flights", today: "2026-10-17" });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ message: "Added 1 task: 1 to Code Blossom.", tasks: [{ source: "quick_add" }] });
  });

  it("captures voice recordings", async () => {
    const { as } = await loggedIn({ structure, transcribe: async () => "book flights" });
    const form = new FormData();
    form.append("audio", new Blob(["abc"], { type: "audio/mp4" }), "voice.m4a");
    form.append("today", "2026-10-17");
    const response = await as("POST", "/api/capture/voice", form);
    expect(response.body).toMatchObject({ transcript: "book flights", tasks: [{ source: "voice" }] });
  });

  it("accepts the iOS Shortcut with a bearer token, as text or audio", async () => {
    const { as, call } = await loggedIn({ structure, transcribe: async () => "book flights" });
    const { body } = await as("POST", "/api/tokens", { label: "Shortcut" });
    const bearer = { authorization: `Bearer ${body.token}` };

    expect((await call("POST", "/api/shortcut/capture", { text: "book flights" })).status).toBe(401);
    const text = await call("POST", "/api/shortcut/capture", { text: "book flights" }, bearer);
    expect(text).toMatchObject({ status: 201, body: { message: "Added 1 task: 1 to Code Blossom." } });

    const form = new FormData();
    form.append("audio", new Blob(["abc"]), "voice.m4a");
    const audio = await call("POST", "/api/shortcut/capture", form, bearer);
    expect(audio.body.tasks[0].source).toBe("shortcut");

    expect((await as("GET", "/api/tokens")).body).toMatchObject([{ label: "Shortcut" }]);
    await as("DELETE", `/api/tokens/${body.apiToken.id}`);
    expect((await call("POST", "/api/shortcut/capture", { text: "x" }, bearer)).status).toBe(401);
  });

  it("does not let a session cookie stand in for the Shortcut token", async () => {
    const { as } = await loggedIn({ structure });
    expect((await as("POST", "/api/shortcut/capture", { text: "x" })).status).toBe(401);
  });
});

describe("external tasks API", () => {
  it("requires a bearer token and supports upsert, list, complete and drop", async () => {
    const { as, call } = await loggedIn();
    const { body } = await as("POST", "/api/tokens", { label: "code-blossom-social" });
    const bearer = { authorization: `Bearer ${body.token}` };

    expect((await as("GET", "/api/external/tasks")).status).toBe(401);

    const created = await call(
      "PUT",
      "/api/external/tasks",
      {
        source: "code-blossom-social",
        sourceRef: "draft:7",
        title: "Approve Instagram reel",
        theme: "Code Blossom",
        deadline: "2026-12-01",
        urgent: true,
        url: "https://social.code-blossom.example/drafts/7",
      },
      bearer,
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ status: "open", themeId: "code-blossom", source: "code-blossom-social", sourceRef: "draft:7" });

    const updated = await call(
      "PUT",
      "/api/external/tasks",
      { source: "code-blossom-social", sourceRef: "draft:7", title: "Approve edited Instagram reel" },
      bearer,
    );
    expect(updated.status).toBe(200);
    expect(updated.body.id).toBe(created.body.id);

    const listed = await call("GET", "/api/external/tasks?source=code-blossom-social&status=open", undefined, bearer);
    expect(listed.body.map((t: { id: string }) => t.id)).toEqual([created.body.id]);

    const completed = await call(
      "POST",
      "/api/external/tasks/complete",
      { source: "code-blossom-social", sourceRef: "draft:7", today: "2026-11-29" },
      bearer,
    );
    expect(completed.body.status).toBe("done");

    const dropped = await call(
      "POST",
      "/api/external/tasks/drop",
      { source: "code-blossom-social", sourceRef: "draft:7" },
      bearer,
    );
    expect(dropped.body.status).toBe("dropped");
  });
});

describe("Todoist import", () => {
  const fetchTodoist = async () => ({
    projects: [{ id: "p1", name: "Personal" }],
    items: [{ id: "t1", content: "Renew passport", project_id: "p1" }],
  });

  it("previews and runs once", async () => {
    const { as } = await loggedIn({ fetchTodoist });
    const preview = await as("GET", "/api/import/todoist/preview");
    expect(preview.body.projects[0].suggestion).toEqual({ kind: "theme", themeId: "personal" });
    const mapping = { p1: preview.body.projects[0].suggestion };
    expect((await as("POST", "/api/import/todoist", { mapping })).body).toMatchObject({ tasks: 1 });
    expect((await as("POST", "/api/import/todoist", { mapping })).status).toBe(409);
  });

  it("explains when the token is missing", async () => {
    const { as } = await loggedIn();
    expect(await as("GET", "/api/import/todoist/preview")).toMatchObject({ status: 503 });
  });
});
