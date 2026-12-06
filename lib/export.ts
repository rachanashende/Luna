// Module 8 — "Download my data": what goes in the export. Pure, no I/O.
//
// Explicit column lists, never "*": storage paths (notes.file_path), user ids
// and anything secret stay out. Rows come from the signed-in user's RLS-bound
// client, so each table only ever contains that user's rows.

export const EXPORT_TABLES = [
  { key: "note_courses", table: "note_folders", columns: "id, name, description, color, icon, created_at" },
  // Metadata only: the files themselves stay in storage (download them from Notes).
  { key: "notes", table: "notes", columns: "id, folder_id, title, file_name, file_type, file_size, created_at, updated_at" },
  { key: "journal", table: "journal", columns: "id, date, mood, body, created_at, updated_at" },
  {
    key: "events",
    table: "events",
    columns: "id, title, date, start_time, end_time, notes, recurrence_days, recurrence_end_date, created_at",
  },
  {
    key: "event_exceptions",
    table: "event_exceptions",
    columns: "id, parent_event_id, occurrence_date, is_cancelled, title, start_time, end_time, notes, created_at",
  },
  { key: "pomodoro_logs", table: "pomodoro_logs", columns: "id, subject, subject_id, duration_min, started_at" },
  { key: "subjects", table: "subjects", columns: "id, name, confidence, exam_date, target_grade, syllabus_text, created_at" },
  {
    key: "study_plan",
    table: "study_plan",
    columns: "id, subject_id, date, topic, details, minutes, position, status, source, event_id, created_at",
  },
] as const;

export type ExportKey = (typeof EXPORT_TABLES)[number]["key"];

/** Rows per request (Supabase's default max-rows) and pages per table. */
export const EXPORT_PAGE_SIZE = 1000;
export const EXPORT_MAX_PAGES = 5;

export type ExportDoc = {
  app: "Luna";
  format: 1;
  exported_at: string;
  account: { email: string | null };
  counts: Record<string, number>;
  /** Tables that hit EXPORT_MAX_PAGES and were cut short. */
  truncated: string[];
  data: Record<string, unknown[]>;
};

export function buildExport(
  rows: Record<string, unknown[]>,
  opts: { email: string | null; now: Date; truncated?: string[] },
): ExportDoc {
  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const t of EXPORT_TABLES) {
    data[t.key] = rows[t.key] ?? [];
    counts[t.key] = data[t.key].length;
  }
  return {
    app: "Luna",
    format: 1,
    exported_at: opts.now.toISOString(),
    account: { email: opts.email },
    counts,
    truncated: opts.truncated ?? [],
    data,
  };
}

export function exportFileName(today: string): string {
  return `luna-export-${today}.json`;
}
