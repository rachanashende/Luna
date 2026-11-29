import type { NewSession, Session } from "./pomodoro";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof json?.error === "string" ? json.error : `Request failed (${res.status})`,
      res.status,
    );
  }
  return json as T;
}

export async function fetchSessions(range: { start: string; end: string }): Promise<Session[]> {
  const sp = new URLSearchParams(range);
  const { sessions } = await request<{ sessions: Session[] }>(`/api/pomodoro?${sp}`);
  return sessions;
}

export async function createSession(input: NewSession): Promise<void> {
  await request("/api/pomodoro", { method: "POST", body: JSON.stringify(input) });
}

export async function deleteSession(id: string): Promise<void> {
  await request(`/api/pomodoro/${id}`, { method: "DELETE" });
}
