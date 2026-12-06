// Module 7 — Study: limits shared by the API, the UI and tests.
// The DB-backed ones must match the checks in supabase/008_study.sql.

export const MAX_SUBJECT_NAME = 80;
export const MAX_TARGET_GRADE = 20;
export const MAX_SYLLABUS_CHARS = 30_000;
export const MIN_CONFIDENCE = 1;
export const MAX_CONFIDENCE = 5;

export const MAX_TOPIC = 200;
export const MAX_DETAILS = 1000;
/** study_plan_minutes_check in 008. */
export const MIN_ITEM_MINUTES = 5;
export const MAX_ITEM_MINUTES = 480;

/** Generated sessions are clamped to this range; 45 min if Gemini leaves it out. */
export const GEN_MIN_MINUTES = 15;
export const GEN_MAX_MINUTES = 240;
export const GEN_DEFAULT_MINUTES = 45;

/** Upper bound on items in one generated plan, and per day. */
export const MAX_PLAN_ITEMS = 120;
export const MAX_ITEMS_PER_DAY = 4;
/** Exams more than this many days away are rejected (keeps plans and prompts small). */
export const MAX_PLAN_DAYS = 365;

/** PDF uploads: Gemini reads them inline. Keep well under the Workers request limits. */
export const MAX_PDF_BYTES = 4 * 1024 * 1024;

/** Items can be moved at most this far from today (catches typos like year 20226). */
export const MAX_DATE_DISTANCE_DAYS = 2 * 365;

export const MAX_SUBJECTS = 50;
