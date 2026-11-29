import { redirect } from "next/navigation";
import { PomodoroView } from "@/components/pomodoro/pomodoro-view";
import { getSupabaseUserClient } from "@/lib/supabase-server";

export default async function PomodoroPage() {
  const ctx = await getSupabaseUserClient();
  if (!ctx) redirect("/login");
  return <PomodoroView userId={ctx.userId} />;
}
