// Module 8 — "Download my data": the signed-in user's rows as one JSON file.
import { NextResponse } from "next/server";
import { getSupabaseUserClient, unauthorized } from "@/lib/supabase-server";
import { appToday } from "@/lib/app-time";
import { EXPORT_MAX_PAGES, EXPORT_PAGE_SIZE, EXPORT_TABLES, buildExport, exportFileName } from "@/lib/export";

/**
 * GET /api/export → attachment luna-export-YYYY-MM-DD.json
 * One parallel query per table (RLS returns only your rows), then further
 * pages only for tables with more than 1,000 rows (at most 5 pages each, so
 * the worst case stays under the Workers limit of 50 subrequests).
 */
export async function GET() {
  const ctx = await getSupabaseUserClient();
  if (!ctx) return unauthorized();
  const db = ctx.supabase;

  const page = (table: string, columns: string, n: number) =>
    db
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .range(n * EXPORT_PAGE_SIZE, (n + 1) * EXPORT_PAGE_SIZE - 1);

  const first = await Promise.all(EXPORT_TABLES.map((t) => page(t.table, t.columns, 0)));
  const rows: Record<string, unknown[]> = {};
  const truncated: string[] = [];

  for (let i = 0; i < EXPORT_TABLES.length; i++) {
    const t = EXPORT_TABLES[i];
    const res = first[i];
    if (res.error) {
      return NextResponse.json({ error: `Couldn't export ${t.key}. Try again.` }, { status: 500 });
    }
    const list: unknown[] = [...(res.data ?? [])];
    let n = 1;
    let last = res.data?.length ?? 0;
    while (last === EXPORT_PAGE_SIZE && n < EXPORT_MAX_PAGES) {
      const more = await page(t.table, t.columns, n++);
      if (more.error) {
        return NextResponse.json({ error: `Couldn't export ${t.key}. Try again.` }, { status: 500 });
      }
      list.push(...(more.data ?? []));
      last = more.data?.length ?? 0;
    }
    if (last === EXPORT_PAGE_SIZE) truncated.push(t.key);
    rows[t.key] = list;
  }

  const doc = buildExport(rows, { email: ctx.email ?? null, now: new Date(), truncated });
  return new NextResponse(JSON.stringify(doc, null, 1), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFileName(appToday())}"`,
      "Cache-Control": "no-store",
    },
  });
}
