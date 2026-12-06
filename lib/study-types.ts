// Module 7 — Study: shared types.

/** A row of `subjects`, as the API returns it. */
export type Subject = {
  id: string;
  name: string;
  /** 1 = not confident at all … 5 = very confident. */
  confidence: number | null;
  /** "YYYY-MM-DD" */
  exam_date: string | null;
  target_grade: string | null;
  syllabus_text: string | null;
  created_at: string;
};

export type SubjectInput = {
  name: string;
  confidence: number | null;
  exam_date: string | null;
  target_grade: string | null;
  syllabus_text: string | null;
};

export type ItemStatus = "pending" | "done";

/** A row of `study_plan`: one study session on a day. */
export type PlanItem = {
  id: string;
  subject_id: string;
  /** "YYYY-MM-DD" */
  date: string;
  topic: string;
  details: string | null;
  minutes: number | null;
  position: number;
  status: ItemStatus;
  source: "ai" | "manual" | null;
  /** Set once the item has been added to the calendar. */
  event_id: string | null;
};

/** A plan item before it is saved (from Gemini, after validation). */
export type PlanItemDraft = {
  date: string;
  topic: string;
  details: string | null;
  minutes: number;
  position: number;
};

export type NewItemInput = {
  subject_id: string;
  date: string;
  topic: string;
  details: string | null;
  minutes: number | null;
};

export type ItemPatch = Partial<{
  date: string;
  topic: string;
  details: string | null;
  minutes: number | null;
  status: ItemStatus;
}>;

export type StudyData = {
  /** Today in the app's timezone, so the page and the server agree. */
  today: string;
  subjects: Subject[];
  items: PlanItem[];
};

export type Progress = {
  total: number;
  done: number;
  /** 0–100, rounded down so 100 only shows when everything is done. */
  pct: number;
  /** Pending items dated before today. */
  overdue: number;
  /** Items dated today (done or not). */
  todayTotal: number;
  todayDone: number;
};
