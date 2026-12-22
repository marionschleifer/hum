import type { StructureCapture, Transcribe } from "./ai/types.ts";
import { sha256Hex } from "./auth/encoding.ts";
import {
  createApiToken,
  createSession,
  endSession,
  hasValidApiToken,
  hasValidSession,
  listApiTokens,
  revokeApiToken,
  sessionCookie,
} from "./auth/sessions.ts";
import {
  listPasskeys,
  loginOptions,
  registrationOptions,
  verifyLogin,
  verifyRegistration,
  type AuthenticationResponse,
  type RegistrationResponse,
} from "./auth/webauthn.ts";
import { captureAudio, captureText, describeCapture, type CaptureResult } from "./capture/capture.ts";
import { fail, isHttpError, type Ctx } from "./context.ts";
import { createRouter, json, readJson, type Handler, type Route } from "./http/router.ts";
import { previewImport, runImport, type ImportTarget, type TodoistData } from "./import/todoist.ts";
import { createProject, listProjects, updateProject, type ProjectInput, type ProjectPatch } from "./projects/projects.ts";
import { completeExternalTask, dropExternalTask, upsertExternalTask, type ExternalTaskInput } from "./tasks/external.ts";
import { todayList } from "./tasks/today.ts";
import {
  completeTask,
  createTask,
  dropTask,
  getTask,
  listCompletedOn,
  listTasks,
  reopenTask,
  restoreTask,
  taskStatuses,
  updateTask,
  type Task,
  type TaskInput,
  type TaskPatch,
  type TaskStatus,
} from "./tasks/tasks.ts";
import { createTheme, findThemeByName, getTheme, listThemes, updateTheme, type ThemeInput, type ThemePatch } from "./themes/themes.ts";

export type AppDeps = {
  ctx: Ctx;
  config: {
    origin: string;
    rpId: string;
    setupToken?: string;
    dailyUpdateTheme?: string;
    dailyUpdateSummaries?: Record<string, string>;
  };
  structure?: StructureCapture;
  transcribe?: Transcribe;
  fetchTodoist?: () => Promise<TodoistData>;
  log?: (message: string, error: unknown) => void;
};

export function createApp(deps: AppDeps): { fetch: (request: Request) => Promise<Response | undefined> } {
  const route = createRouter([
    ...authRoutes(deps),
    ...dataRoutes(deps),
    ...captureRoutes(deps),
    ...externalRoutes(deps),
    ...settingsRoutes(deps),
  ]);
  return {
    fetch: async (request) => {
      try {
        return await route(request);
      } catch (error) {
        if (isHttpError(error)) return json({ error: error.message }, error.status);
        (deps.log ?? console.error)(`${request.method} ${new URL(request.url).pathname} failed`, error);
        return json({ error: "Something went wrong" }, 500);
      }
    },
  };
}

export function todayOr(ctx: Ctx, value: string | undefined): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return ctx.now().toLocaleDateString("en-CA");
}

function authRoutes(deps: AppDeps): Route[] {
  const { ctx, config } = deps;
  const secure = config.origin.startsWith("https://");
  const mayRegister = (request: Request, setupToken: string | undefined) =>
    hasValidSession(ctx, request) ||
    (config.setupToken !== undefined && setupToken !== undefined && sha256Hex(setupToken) === sha256Hex(config.setupToken));
  const withNewSession = (body: unknown) => {
    const { token, maxAgeSeconds } = createSession(ctx);
    return json(body, 200, { "set-cookie": sessionCookie(token, maxAgeSeconds, secure) });
  };
  return [
    route("GET", "/api/auth/status", (request) =>
      json({ loggedIn: hasValidSession(ctx, request), hasPasskey: listPasskeys(ctx).length > 0, origin: config.origin }),
    ),
    route("POST", "/api/auth/register/options", async (request) => {
      const body = await readJson<{ setupToken?: string }>(request);
      if (!mayRegister(request, body.setupToken)) fail(401, "Setup token required");
      return json(registrationOptions(ctx, config));
    }),
    route("POST", "/api/auth/register/verify", async (request) => {
      const body = await readJson<{ setupToken?: string; label?: string; credential: RegistrationResponse }>(request);
      if (!mayRegister(request, body.setupToken)) fail(401, "Setup token required");
      const passkey = await verifyRegistration(ctx, config, body.credential, body.label ?? "Passkey");
      return withNewSession({ passkey });
    }),
    route("POST", "/api/auth/login/options", () => json(loginOptions(ctx, config))),
    route("POST", "/api/auth/login/verify", async (request) => {
      const body = await readJson<{ credential: AuthenticationResponse }>(request);
      await verifyLogin(ctx, config, body.credential);
      return withNewSession({ ok: true });
    }),
    route("POST", "/api/auth/logout", (request) => {
      endSession(ctx, request);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0, secure) });
    }),
  ];
}

function dataRoutes(deps: AppDeps): Route[] {
  const { ctx } = deps;
  const guard = sessionGuard(deps);
  return [
    guard("GET", "/api/themes", (request) =>
      json(listThemes(ctx, { includeArchived: query(request, "archived") === "1" })),
    ),
    guard("POST", "/api/themes", async (request) => json(createTheme(ctx, await readJson<ThemeInput>(request)), 201)),
    guard("PATCH", "/api/themes/:id", async (request, { id }) =>
      json(updateTheme(ctx, id!, await readJson<ThemePatch>(request))),
    ),
    guard("GET", "/api/projects", (request) =>
      json(listProjects(ctx, { themeId: query(request, "theme"), includeArchived: query(request, "archived") === "1" })),
    ),
    guard("POST", "/api/projects", async (request) =>
      json(createProject(ctx, await readJson<ProjectInput>(request)), 201),
    ),
    guard("PATCH", "/api/projects/:id", async (request, { id }) =>
      json(updateProject(ctx, id!, await readJson<ProjectPatch>(request))),
    ),
    guard("GET", "/api/tasks", (request) => {
      const status = parseStatuses(query(request, "status"));
      const urgent = query(request, "urgent");
      const tasks = listTasks(
        ctx,
        {
          status,
          themeId: query(request, "theme"),
          projectId: query(request, "project"),
          parentId: query(request, "parent"),
          source: query(request, "source"),
          urgent: urgent === undefined ? undefined : urgent === "1",
        },
        todayOr(ctx, query(request, "today")),
      );
      return json(tasks);
    }),
    guard("GET", "/api/today", (request) => {
      const day = todayOr(ctx, query(request, "today"));
      const active = listTasks(ctx, { status: ["open", "inbox"] }, day);
      const tasks = todayList(active, day);
      const ids = new Set(tasks.map((task) => task.id));
      return json([...tasks, ...active.filter((task) => task.parentId && ids.has(task.parentId))]);
    }),
    guard("GET", "/api/done", (request) => {
      const tasks = listCompletedOn(ctx, todayOr(ctx, query(request, "day"))).filter(inDailyUpdate(ctx, deps.config.dailyUpdateTheme));
      const ids = new Set(tasks.map((task) => task.id));
      const summaries = deps.config.dailyUpdateSummaries ?? {};
      return json(
        tasks.map((task) => ({
          ...task,
          summary: summaries[task.source],
          parentTitle: task.parentId && !ids.has(task.parentId) ? getTask(ctx, task.parentId)?.title : undefined,
        })),
      );
    }),
    guard("POST", "/api/tasks", async (request) => {
      const body = await readJson<Omit<TaskInput, "source">>(request);
      return json(createTask(ctx, { ...body, source: "manual" }), 201);
    }),
    guard("GET", "/api/tasks/:id", (request, { id }) => {
      const task = getTask(ctx, id!) ?? fail(404, "Task not found");
      return json({ ...task, subtasks: listTasks(ctx, { parentId: task.id }, todayOr(ctx, query(request, "today"))) });
    }),
    guard("PATCH", "/api/tasks/:id", async (request, { id }) => json(updateTask(ctx, id!, await readJson<TaskPatch>(request)))),
    guard("POST", "/api/tasks/:id/complete", async (request, { id }) =>
      json(completeTask(ctx, id!, todayOr(ctx, (await optionalJson<{ today?: string }>(request)).today))),
    ),
    guard("POST", "/api/tasks/:id/reopen", async (request, { id }) =>
      json(reopenTask(ctx, id!, todayOr(ctx, (await optionalJson<{ today?: string }>(request)).today))),
    ),
    guard("POST", "/api/tasks/:id/drop", (_request, { id }) => json(dropTask(ctx, id!))),
    guard("POST", "/api/tasks/:id/restore", (_request, { id }) => json(restoreTask(ctx, id!))),
  ];
}

function captureRoutes(deps: AppDeps): Route[] {
  const { ctx } = deps;
  const guard = sessionGuard(deps);
  const respond = (result: CaptureResult) =>
    json({ ...result, message: describeCapture(result, (id) => getTheme(ctx, id)?.name) }, 201);
  return [
    guard("POST", "/api/capture", async (request) => {
      const body = await readJson<{ text?: string; today?: string }>(request);
      return respond(await captureText(deps, body.text ?? "", { source: "quick_add", today: todayOr(ctx, body.today) }));
    }),
    guard("POST", "/api/capture/voice", async (request) => {
      const { audio, today } = await readAudio(request);
      return respond(await captureAudio(deps, audio, { source: "voice", today: todayOr(ctx, today) }));
    }),
    route("POST", "/api/shortcut/capture", tokenCapture("shortcut")),
    route("POST", "/api/cli/capture", tokenCapture("cli")),
  ];

  function tokenCapture(source: "shortcut" | "cli"): Handler {
    return async (request) => {
      if (!hasValidApiToken(ctx, request)) fail(401, "Invalid token");
      const isForm = (request.headers.get("content-type") ?? "").includes("multipart/form-data");
      if (isForm) {
        const { audio, today } = await readAudio(request);
        return respond(await captureAudio(deps, audio, { source, today: todayOr(ctx, today) }));
      }
      const body = await readJson<{ text?: string; today?: string }>(request);
      return respond(await captureText(deps, body.text ?? "", { source, today: todayOr(ctx, body.today) }));
    };
  }
}

function externalRoutes(deps: AppDeps): Route[] {
  const { ctx } = deps;
  const guard = tokenGuard(deps);
  return [
    guard("GET", "/api/external/tasks", (request) => {
      const status = parseStatuses(query(request, "status"));
      const tasks = listTasks(
        ctx,
        {
          status,
          source: query(request, "source"),
          themeId: query(request, "theme"),
          topLevelOnly: true,
        },
        todayOr(ctx, query(request, "today")),
      );
      return json(tasks);
    }),
    guard("PUT", "/api/external/tasks", async (request) => {
      const body = await readJson<ExternalTaskInput & { today?: string }>(request);
      const { task, created } = upsertExternalTask(ctx, body, todayOr(ctx, body.today));
      return json(task, created ? 201 : 200);
    }),
    guard("POST", "/api/external/tasks/complete", async (request) => {
      const body = await readJson<{ source?: string; sourceRef?: string; today?: string }>(request);
      return json(completeExternalTask(ctx, body.source ?? "", body.sourceRef ?? "", todayOr(ctx, body.today)));
    }),
    guard("POST", "/api/external/tasks/drop", async (request) => {
      const body = await readJson<{ source?: string; sourceRef?: string }>(request);
      return json(dropExternalTask(ctx, body.source ?? "", body.sourceRef ?? ""));
    }),
  ];
}

function settingsRoutes(deps: AppDeps): Route[] {
  const { ctx } = deps;
  const guard = sessionGuard(deps);
  const todoist = () => deps.fetchTodoist ?? fail(503, "Set TODOIST_API_TOKEN to import from Todoist");
  return [
    guard("GET", "/api/passkeys", () => json(listPasskeys(ctx))),
    guard("GET", "/api/tokens", () => json(listApiTokens(ctx))),
    guard("POST", "/api/tokens", async (request) => {
      const body = await readJson<{ label?: string }>(request);
      return json(createApiToken(ctx, body.label ?? ""), 201);
    }),
    guard("DELETE", "/api/tokens/:id", (_request, { id }) => {
      revokeApiToken(ctx, id!);
      return json({ ok: true });
    }),
    guard("GET", "/api/import/todoist/preview", async () => json(previewImport(ctx, await todoist()()))),
    guard("POST", "/api/import/todoist", async (request) => {
      const body = await readJson<{ mapping?: Record<string, ImportTarget> }>(request);
      return json(runImport(ctx, await todoist()(), body.mapping ?? {}));
    }),
  ];
}

function sessionGuard(deps: AppDeps) {
  return (method: string, path: string, handler: Handler): Route =>
    route(method, path, (request, params) => {
      if (!hasValidSession(deps.ctx, request)) fail(401, "Not logged in");
      const origin = request.headers.get("origin");
      if (method !== "GET" && origin && origin !== deps.config.origin) fail(403, "Cross-origin request blocked");
      return handler(request, params);
    });
}

function tokenGuard(deps: AppDeps) {
  return (method: string, path: string, handler: Handler): Route =>
    route(method, path, (request, params) => {
      if (!hasValidApiToken(deps.ctx, request)) fail(401, "Invalid token");
      return handler(request, params);
    });
}

function route(method: string, path: string, handler: Handler): Route {
  return { method, path, handler };
}

function query(request: Request, name: string): string | undefined {
  return new URL(request.url).searchParams.get(name) ?? undefined;
}

function parseStatuses(value: string | undefined): TaskStatus[] | undefined {
  const status = value?.split(",").filter(Boolean);
  if (status?.some((s) => !taskStatuses.includes(s as TaskStatus))) fail(400, "Invalid status");
  return status as TaskStatus[] | undefined;
}

function inDailyUpdate(ctx: Ctx, themeName: string | undefined): (task: Task) => boolean {
  if (!themeName) return () => true;
  const theme = findThemeByName(ctx, themeName) ?? fail(404, `No theme named "${themeName}" for the daily update`);
  return (task) => task.themeId === theme.id;
}

async function optionalJson<T extends object>(request: Request): Promise<Partial<T>> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as Partial<T>;
  } catch {
    return fail(400, "Invalid JSON");
  }
}

async function readAudio(request: Request): Promise<{ audio: Blob; today?: string }> {
  const form = await request.formData().catch(() => fail(400, "Expected a form upload"));
  const audio = form.get("audio");
  if (!(audio instanceof Blob)) fail(400, "Missing audio");
  const today = form.get("today");
  return { audio, today: typeof today === "string" ? today : undefined };
}
