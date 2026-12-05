// Module 6 — Pomodoro: browser fetch helpers for /api/pomodoro.

import type { PomodoroLog, PomodoroLogInput, PomodoroSubject } from "./pomodoro-types";

/** An error with the server's message and HTTP status (0 = network failure). */
export class PomodoroApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
    });
  } catch {
    throw new PomodoroApiError("Network error — check your connection", 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new PomodoroApiError(
      typeof json?.error === "string" ? json.error : `Request failed (${res.status})`,
      res.status,
    );
  }
  return json as T;
}

/** Logs that started in [start, end), newest first. */
export async function fetchLogs(start: string, end: string): Promise<PomodoroLog[]> {
  const sp = new URLSearchParams({ start, end });
  const { logs } = await request<{ logs: PomodoroLog[] }>(`/api/pomodoro?${sp}`);
  return logs;
}

export async function fetchSubjects(): Promise<PomodoroSubject[]> {
  const { subjects } = await request<{ subjects: PomodoroSubject[] }>(
    "/api/pomodoro?subjects=1",
  );
  return subjects;
}

export async function createLog(input: PomodoroLogInput): Promise<PomodoroLog> {
  const { log } = await request<{ log: PomodoroLog }>("/api/pomodoro", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return log;
}

export async function deleteLog(id: string): Promise<void> {
  await request<{ ok: true }>(`/api/pomodoro/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
