import { fail, type Ctx } from "../context.ts";
import { findProjectByName, getProject } from "../projects/projects.ts";
import { findThemeByName, getTheme } from "../themes/themes.ts";
import {
  completeTask,
  createTask,
  dropTask,
  getTaskBySourceRef,
  reopenTask,
  restoreTask,
  updateTask,
  type Size,
  type Stakes,
  type Task,
} from "./tasks.ts";

export type ExternalTaskInput = {
  source: string;
  sourceRef: string;
  title: string;
  notes?: string;
  url?: string;
  theme?: string;
  project?: string;
  deadline?: string;
  deadlineFixed?: boolean;
  urgent?: boolean;
  priority?: string;
  essential?: boolean;
  size?: Size;
  stakes?: Stakes;
  labels?: string[];
  notBefore?: string;
  reopen?: boolean;
};

export type UpsertResult = { task: Task; created: boolean };

export function upsertExternalTask(ctx: Ctx, input: ExternalTaskInput, today: string): UpsertResult {
  const source = requireField(input.source, "Source is required");
  const sourceRef = requireField(input.sourceRef, "sourceRef is required");
  const placement = resolveExternalPlacement(ctx, input.theme, input.project);
  const urgent = urgentFrom(input);
  const existing = getTaskBySourceRef(ctx, source, sourceRef);
  if (!existing) {
    const task = createTask(ctx, {
      title: input.title,
      notes: input.notes,
      url: input.url,
      themeId: placement.themeId,
      projectId: placement.projectId,
      deadline: input.deadline,
      deadlineFixed: input.deadlineFixed,
      urgent,
      size: input.size,
      sizeConfirmed: input.size !== undefined,
      stakes: input.stakes,
      labels: input.labels,
      notBefore: input.notBefore,
      source,
      sourceRef,
    });
    return { task, created: true };
  }

  if (existing.status === "done" || existing.status === "dropped") {
    if (!input.reopen) return { task: existing, created: false };
    if (existing.status === "done") reopenTask(ctx, existing.id, today);
    else restoreTask(ctx, existing.id);
  }

  const task = updateTask(ctx, existing.id, {
    title: input.title,
    notes: input.notes,
    url: input.url,
    themeId: placement.themeId,
    projectId: placement.projectId,
    deadline: input.deadline,
    deadlineFixed: input.deadlineFixed,
    urgent,
    size: input.size,
    stakes: input.stakes,
    labels: input.labels,
    notBefore: input.notBefore,
  });
  return { task, created: false };
}

export function completeExternalTask(ctx: Ctx, source: string, sourceRef: string, today: string): Task {
  const task = requireExternalTask(ctx, source, sourceRef);
  if (task.status === "done" || task.status === "dropped") return task;
  return completeTask(ctx, task.id, today);
}

export function dropExternalTask(ctx: Ctx, source: string, sourceRef: string): Task {
  const task = requireExternalTask(ctx, source, sourceRef);
  return dropTask(ctx, task.id);
}

function urgentFrom(input: ExternalTaskInput): boolean | undefined {
  if (input.urgent !== undefined) return input.urgent;
  if (input.essential === undefined && input.priority === undefined) return undefined;
  return input.essential === true || input.priority === "high";
}

function requireExternalTask(ctx: Ctx, source: string, sourceRef: string): Task {
  const cleanSource = requireField(source, "Source is required");
  const cleanRef = requireField(sourceRef, "sourceRef is required");
  return getTaskBySourceRef(ctx, cleanSource, cleanRef) ?? fail(404, "Task not found");
}

function resolveExternalPlacement(
  ctx: Ctx,
  themeInput: string | undefined,
  projectInput: string | undefined,
): { themeId?: string; projectId?: string } {
  const theme = resolveTheme(ctx, themeInput);
  if (!theme) return {};
  const project = resolveProject(ctx, theme.id, projectInput);
  return { themeId: theme.id, projectId: project?.id };
}

function resolveTheme(ctx: Ctx, value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return getTheme(ctx, trimmed) ?? findThemeByName(ctx, trimmed);
}

function resolveProject(ctx: Ctx, themeId: string, value: string | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const byId = getProject(ctx, trimmed);
  if (byId && byId.themeId === themeId) return byId;
  return findProjectByName(ctx, themeId, trimmed);
}

function requireField(value: string | undefined, message: string): string {
  const trimmed = value?.trim();
  if (!trimmed) fail(400, message);
  return trimmed;
}
