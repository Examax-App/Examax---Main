import type { Metadata } from "next";
import { LoginFrame } from "@/components/tutors/login/LoginFrame";
import { TutorLogin } from "@/components/tutors/login/TutorLogin";

export const metadata: Metadata = {
  title: "Zaloguj się do Examax dla nauczycieli",
  description: "Logowanie dla nauczycieli i korepetytorów.",
  /* An account form, not a page to land on from search; its links still count. */
  robots: { index: false, follow: true },
};

/** The login of teachers and tutors, shown at /login of their own address (lib/tutorsHost.ts). A page only: nobody can log in yet, and nothing typed is sent. */
export default function TutorsLoginPage() {
  return (
    <LoginFrame>
      <TutorLogin />
    </LoginFrame>
  );
}
