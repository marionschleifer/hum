import type { CaptureResult } from "../src/capture/capture.ts";
import type { Project } from "../src/projects/projects.ts";
import type { Task } from "../src/tasks/tasks.ts";
import type { Theme } from "../src/themes/themes.ts";
import { today } from "./dom.ts";

export type { Project, Task, Theme };
export type CaptureResponse = CaptureResult & { message: string };

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: {} };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)["content-type"] = "application/json";
  }
  const response = await fetch(path, init);
  const data = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (response.status === 401 && !path.startsWith("/api/auth")) {
    window.dispatchEvent(new Event("hum:logged-out"));
  }
  if (!response.ok) throw new Error((data as { error?: string } | undefined)?.error ?? `Request failed (${response.status})`);
  return data as T;
}

export const tasksApi = {
  list: (params: Record<string, string>) =>
    api<Task[]>("GET", `/api/tasks?${new URLSearchParams({ today: today(), ...params })}`),
  today: () => api<Task[]>("GET", `/api/today?today=${today()}`),
  doneToday: () => api<(Task & { parentTitle?: string })[]>("GET", `/api/done?day=${today()}`),
  get: (id: string) => api<Task & { subtasks: Task[] }>("GET", `/api/tasks/${id}?today=${today()}`),
  create: (input: Record<string, unknown>) => api<Task>("POST", "/api/tasks", input),
  update: (id: string, patch: Record<string, unknown>) => api<Task>("PATCH", `/api/tasks/${id}`, patch),
  complete: (id: string, on = today()) => api<Task>("POST", `/api/tasks/${id}/complete`, { today: on }),
  reopen: (id: string, on = today()) => api<Task>("POST", `/api/tasks/${id}/reopen`, { today: on }),
  drop: (id: string) => api<Task>("POST", `/api/tasks/${id}/drop`),
  restore: (id: string) => api<Task>("POST", `/api/tasks/${id}/restore`),
};
