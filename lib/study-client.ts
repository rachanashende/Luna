// Module 7 — Study: browser fetch helpers for /api/study-plan.

import type { ItemPatch, NewItemInput, PlanItem, StudyData, Subject, SubjectInput } from "./study-types";

/** An error with the server's message and HTTP status (0 = network failure). */
export class StudyApiError extends Error {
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
    throw new StudyApiError("Network error — check your connection", 0);
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new StudyApiError(
      typeof json?.error === "string" ? json.error : `Request failed (${res.status})`,
      res.status,
    );
  }
  return json as T;
}

export function fetchStudyData(): Promise<StudyData> {
  return request<StudyData>("/api/study-plan");
}

export async function createSubject(input: SubjectInput): Promise<Subject> {
  const { subject } = await request<{ subject: Subject }>("/api/study-plan/subjects", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return subject;
}

export async function updateSubject(id: string, input: Partial<SubjectInput>): Promise<Subject> {
  const { subject } = await request<{ subject: Subject }>(`/api/study-plan/subjects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  return subject;
}

export async function deleteSubject(id: string): Promise<void> {
  await request(`/api/study-plan/subjects/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/**
 * Saves the typed syllabus on the subject if it changed, then asks the server
 * to generate a plan. A PDF goes as the raw request body (no multipart).
 */
export async function generatePlan(input: {
  subjectId: string;
  syllabus: string;
  savedSyllabus: string | null;
  file: File | null;
}): Promise<{ inserted: number; dropped: number }> {
  const text = input.syllabus.trim() || null;
  if (text !== (input.savedSyllabus?.trim() || null)) {
    await updateSubject(input.subjectId, { syllabus_text: text });
  }
  const url = `/api/study-plan?subject_id=${encodeURIComponent(input.subjectId)}`;
  return request(url, input.file
    ? { method: "POST", body: input.file, headers: { "Content-Type": "application/pdf" } }
    : { method: "POST" });
}

export async function createItem(input: NewItemInput): Promise<PlanItem> {
  const { item } = await request<{ item: PlanItem }>("/api/study-plan/items", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return item;
}

export async function updateItem(id: string, patch: ItemPatch): Promise<PlanItem> {
  const { item } = await request<{ item: PlanItem }>(`/api/study-plan/items/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  return item;
}

export async function deleteItem(id: string): Promise<void> {
  await request(`/api/study-plan/items/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function addPlanToCalendar(subjectId: string): Promise<number> {
  const { added } = await request<{ added: number }>("/api/study-plan/calendar", {
    method: "POST",
    body: JSON.stringify({ subject_id: subjectId }),
  });
  return added;
}
