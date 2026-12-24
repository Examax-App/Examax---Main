import { redirect } from "next/navigation";

/** The conversations moved into the chat's own list; old links land there. */
export default function ChatHistoryPage() {
  redirect("/dashboard/tutor");
}
