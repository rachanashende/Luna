import { redirect } from "next/navigation";
import { StudyView } from "@/components/study/study-view";
import { getSupabaseUserClient } from "@/lib/supabase-server";

export default async function StudyPage() {
  const ctx = await getSupabaseUserClient();
  if (!ctx) redirect("/login");
  return <StudyView />;
}
