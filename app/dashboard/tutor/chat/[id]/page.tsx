import type { Metadata } from "next";
import { TutorWorkspace } from "@/components/dashboard/ai/Workspace";

export const metadata: Metadata = { title: "Rozmowa" };

export default async function ChatPage({ params }: PageProps<"/dashboard/tutor/chat/[id]">) {
  const { id } = await params;
  return <TutorWorkspace chatId={id} />;
}
