import { getDashboardData, getGreeting, getTodayLong, FOCUS_GOAL_MINUTES } from "@/lib/dashboard-data";
import { daySummary } from "@/lib/dashboard-summary";
import { DashboardHero } from "@/components/dashboard/hero";
import { QuickActions } from "@/components/dashboard/quick-actions";
import { FocusCard } from "@/components/dashboard/focus-card";
import { StatRow } from "@/components/dashboard/stat-row";
import { TodaySchedule } from "@/components/dashboard/today-schedule";
import { StudyCard } from "@/components/dashboard/study-card";
import { RecentNotes } from "@/components/dashboard/recent-notes";
import { DataCard } from "@/components/dashboard/data-card";
import { BookHeart } from "lucide-react";

export default async function DashboardPage() {
  const data = await getDashboardData();
  const failed = new Set(data.failed);
  const { streak, loggedToday } = data.journal;

  return (
    <div className="mx-auto w-full max-w-5xl">
      <DashboardHero greeting={getGreeting()} today={getTodayLong()} summary={daySummary(data)} />
      <QuickActions />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <TodaySchedule events={data.events} failed={failed.has("events")} />
          <StudyCard study={data.study} failed={failed.has("study")} />
        </div>

        <div className="min-w-0 space-y-3">
          <FocusCard
            minutes={data.focusMinutesToday}
            sessions={data.focusSessionsToday}
            goalMinutes={FOCUS_GOAL_MINUTES}
          />
          <StatRow
            href="/journal"
            icon={BookHeart}
            label="Journal"
            value={
              failed.has("journal")
                ? "—"
                : `${loggedToday ? "Logged today" : "Not yet today"}${streak > 0 ? ` · ${streak}-day streak` : ""}`
            }
            tag="pink"
          />
          <RecentNotes notes={data.recentNotes} count={data.notesCount} failed={failed.has("notes")} />
          <DataCard />
        </div>
      </div>
    </div>
  );
}
