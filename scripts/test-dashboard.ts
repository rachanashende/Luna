// Module 8 — Dashboard summaries and "Download my data": tests for the pure helpers.
// Run under several timezones (all must pass):
//   TZ=Asia/Kolkata npx tsx scripts/test-dashboard.ts
//   TZ=UTC npx tsx scripts/test-dashboard.ts
//   TZ=America/Los_Angeles npx tsx scripts/test-dashboard.ts
import { readFileSync } from "node:fs";
import {
  daySummary,
  summarizeEvents,
  summarizeFocus,
  summarizeJournal,
  summarizeNotes,
  summarizeStudy,
} from "../lib/dashboard-summary";
import { EXPORT_MAX_PAGES, EXPORT_PAGE_SIZE, EXPORT_TABLES, buildExport, exportFileName } from "../lib/export";
import type { EventExceptionRow, EventRow } from "../lib/events-types";

let failures = 0;
function assertEqual(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    failures++;
    console.error(`FAIL: ${label}\n  expected: ${e}\n  actual:   ${a}`);
  } else {
    console.log(`ok: ${label}`);
  }
}

const TODAY = "2026-12-07"; // a Monday

function ev(p: Partial<EventRow> & { id: string }): EventRow {
  return {
    title: p.id,
    date: TODAY,
    start_time: null,
    end_time: null,
    notes: null,
    recurrence_days: null,
    recurrence_end_date: null,
    created_at: "2026-12-01T00:00:00Z",
    ...p,
  };
}

// ---- events -------------------------------------------------------------
{
  const rows = [
    ev({ id: "a", title: "Lecture", start_time: "10:00", end_time: "11:00" }),
    ev({ id: "b", title: "All day thing" }),
    ev({ id: "r", title: "Gym", date: "2026-11-02", start_time: "07:00", recurrence_days: [1, 3] }), // Mon, Wed
    ev({ id: "w", title: "Wed only", date: "2026-11-04", recurrence_days: [3] }),
    ev({ id: "ended", title: "Ended", date: "2026-10-05", recurrence_days: [1], recurrence_end_date: "2026-11-30" }),
  ];
  const out = summarizeEvents([...rows, rows[2]], [], TODAY); // duplicate row from the overlapping queries
  assertEqual(
    out.map((e) => e.title).sort(),
    ["All day thing", "Gym", "Lecture"],
    "events: one-off + matching recurring, no duplicates, no ended or other-weekday series",
  );
  assertEqual(out.find((e) => e.title === "Gym")?.recurring, true, "events: recurring flag");
  assertEqual(out.find((e) => e.title === "Lecture")?.start_time, "10:00", "events: start time kept");

  const cancel: EventExceptionRow = {
    id: "x1",
    parent_event_id: "r",
    occurrence_date: TODAY,
    is_cancelled: true,
    title: null,
    start_time: null,
    end_time: null,
    notes: null,
    created_at: "2026-12-01T00:00:00Z",
  } as EventExceptionRow;
  assertEqual(
    summarizeEvents(rows, [cancel], TODAY).some((e) => e.title === "Gym"),
    false,
    "events: cancelled occurrence hidden",
  );
  const moved = { ...cancel, is_cancelled: false, title: "Gym (late)", start_time: "19:00" } as EventExceptionRow;
  const edited = summarizeEvents(rows, [moved], TODAY).find((e) => e.id.startsWith("r:"));
  assertEqual([edited?.title, edited?.start_time], ["Gym (late)", "19:00"], "events: edited occurrence applied");
  assertEqual(summarizeEvents([], [], TODAY), [], "events: none");
}

// ---- notes --------------------------------------------------------------
{
  const out = summarizeNotes([
    { id: "1", title: "  Week 3  ", folder_id: "f", updated_at: "x", note_folders: { name: "Bio", icon: "🧬" } },
    { id: "2", title: null, folder_id: "f", updated_at: "y", note_folders: [{ name: "Chem", icon: null }] },
    { id: "3", title: "", folder_id: null, updated_at: "z", note_folders: null },
  ]);
  assertEqual(out.map((n) => n.title), ["Week 3", "Untitled", "Untitled"], "notes: trimmed titles, Untitled fallback");
  assertEqual(out.map((n) => n.folderName), ["Bio", "Chem", null], "notes: folder as object or array");
}

// ---- journal ------------------------------------------------------------
{
  const run = ["2026-12-07", "2026-12-06", "2026-12-05", "2026-12-03"];
  assertEqual(summarizeJournal(run, TODAY), { loggedToday: true, streak: 3 }, "journal: logged today, 3-day streak");
  assertEqual(
    summarizeJournal(run.slice(1), TODAY),
    { loggedToday: false, streak: 2 },
    "journal: not yet today keeps yesterday's streak",
  );
  assertEqual(summarizeJournal(["2026-12-05"], TODAY), { loggedToday: false, streak: 0 }, "journal: gap breaks streak");
  assertEqual(summarizeJournal([], TODAY), { loggedToday: false, streak: 0 }, "journal: empty");
  assertEqual(
    summarizeJournal(["2027-01-01", "2026-12-31"], "2027-01-01").streak,
    2,
    "journal: streak across new year",
  );
}

// ---- focus --------------------------------------------------------------
assertEqual(
  summarizeFocus([{ duration_min: 25 }, { duration_min: 50 }, { duration_min: null }]),
  { minutes: 75, sessions: 3 },
  "focus: minutes summed, null counts as 0",
);
assertEqual(summarizeFocus([]), { minutes: 0, sessions: 0 }, "focus: none");

// ---- study --------------------------------------------------------------
{
  const subjects = [
    { id: "s1", name: "Biology", exam_date: "2026-12-20" },
    { id: "s2", name: "Chemistry", exam_date: "2026-12-10" },
    { id: "s3", name: "Old", exam_date: "2026-11-01" },
    { id: "s4", name: "No exam", exam_date: null },
  ];
  const item = (subject_id: string, date: string, status: string, topic: string, position = 0) => ({
    subject_id,
    date,
    status,
    topic,
    position,
  });
  const items = [
    item("s1", "2026-12-05", "done", "Cells"),
    item("s1", "2026-12-06", "pending", "Genetics"), // overdue
    item("s1", TODAY, "pending", "Evolution", 2),
    item("s2", TODAY, "pending", "Moles", 1),
    item("s2", TODAY, "done", "Bonds", 0),
    item("s1", TODAY, "pending", "Ecology", 3),
    item("s1", TODAY, "pending", "Plants", 4),
    item("s2", TODAY, "pending", "Acids", 5),
    item("s2", "2026-12-08", "pending", "Organic"),
    item("s1", "2026-12-01", "done", "Intro"),
  ];
  const s = summarizeStudy(subjects, items, TODAY);
  assertEqual([s.subjects, s.total, s.done, s.overdue], [4, 10, 3, 1], "study: counts (done past item isn't overdue)");
  assertEqual(s.pct, 30, "study: percentage");
  assertEqual(s.today.map((t) => t.topic), ["Moles", "Evolution", "Ecology", "Plants"], "study: today in plan order, max 4");
  assertEqual(s.today[0].subject, "Chemistry", "study: today shows subject name");
  assertEqual([s.todayTotal, s.todayLeft], [6, 5], "study: today total vs left (all, not just shown)");
  assertEqual(s.nextExam, { subject: "Chemistry", date: "2026-12-10", inDays: 3 }, "study: next exam skips past/none");
  assertEqual(summarizeStudy([], [], TODAY).pct, 0, "study: empty → 0%");
  assertEqual(
    summarizeStudy(subjects, [item("s1", "2026-12-01", "done", "a"), item("s1", "2026-12-02", "pending", "b"), item("s1", "2026-12-30", "pending", "c")], TODAY).pct,
    33,
    "study: percentage rounds down",
  );
  assertEqual(
    summarizeStudy([{ id: "s", name: "X", exam_date: TODAY }], [], TODAY).nextExam?.inDays,
    0,
    "study: exam today counts",
  );
}

// ---- day summary --------------------------------------------------------
{
  const study = summarizeStudy([], [], TODAY);
  assertEqual(daySummary({ events: [], focusMinutesToday: 0, study }), "A quiet day so far.", "summary: quiet day");
  const one = summarizeEvents([ev({ id: "a" })], [], TODAY);
  assertEqual(
    daySummary({ events: one, focusMinutesToday: 45, study: { ...study, todayLeft: 2 } }),
    "1 event · 45 min focused · 2 study sessions left today.",
    "summary: all parts, singular/plural",
  );
}

// ---- export -------------------------------------------------------------
{
  const keys = EXPORT_TABLES.map((t) => t.key);
  assertEqual(
    keys,
    ["note_courses", "notes", "journal", "events", "event_exceptions", "pomodoro_logs", "subjects", "study_plan"],
    "export: every table the spec lists",
  );
  for (const t of EXPORT_TABLES) {
    const cols = t.columns.split(",").map((c) => c.trim());
    assertEqual(cols.includes("*") || cols.includes("user_id"), false, `export: ${t.key} has explicit columns, no user_id`);
    assertEqual(cols.includes("id"), true, `export: ${t.key} includes id (needed for paging order)`);
  }
  const notes = EXPORT_TABLES.find((t) => t.key === "notes")!.columns;
  assertEqual(/file_path|\bbody\b/.test(notes), false, "export: notes are metadata only (no storage path, no body)");
  assertEqual(EXPORT_PAGE_SIZE <= 1000, true, "export: page size within Supabase max-rows");
  assertEqual(
    EXPORT_TABLES.length * EXPORT_MAX_PAGES + 2 < 50,
    true,
    "export: worst-case subrequests under the Workers limit of 50",
  );

  const doc = buildExport(
    { journal: [{ id: "j" }], events: [{ id: "e1" }, { id: "e2" }] },
    { email: "test@example.com", now: new Date("2026-12-07T04:00:00Z"), truncated: ["events"] },
  );
  assertEqual(Object.keys(doc.data), keys, "export: every key present even when empty");
  assertEqual([doc.counts.journal, doc.counts.events, doc.counts.notes], [1, 2, 0], "export: counts");
  assertEqual([doc.app, doc.format, doc.exported_at], ["Luna", 1, "2026-12-07T04:00:00.000Z"], "export: header");
  assertEqual(doc.truncated, ["events"], "export: truncated list passed through");
  assertEqual(exportFileName(TODAY), "luna-export-2026-12-07.json", "export: file name");

  // The route stays signed-in only and never sends a cached copy.
  const route = readFileSync(new URL("../app/api/export/route.ts", import.meta.url), "utf8");
  assertEqual(/if \(!ctx\) return unauthorized\(\)/.test(route), true, "export route: signed-out → 401");
  assertEqual(/"Cache-Control": "no-store"/.test(route), true, "export route: no-store");
  assertEqual(/service_role|SERVICE_ROLE/.test(route), false, "export route: no service-role client (RLS applies)");
}

// ---- cost guard ---------------------------------------------------------
{
  const src = readFileSync(new URL("../lib/dashboard-data.ts", import.meta.url), "utf8");
  const queries = (src.match(/supabase\s*\.from\(/g) ?? []).length;
  assertEqual(queries, 8, "dashboard: 8 queries in one parallel batch");
  const limited = (src.match(/\.limit\(\d+\)/g) ?? []).length;
  assertEqual(limited, 8, "dashboard: every query is limited");
}

if (failures > 0) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log("\nAll dashboard tests passed.");
