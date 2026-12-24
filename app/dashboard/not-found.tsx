"use client";

import { usePathname } from "next/navigation";
import { PanelErrorScreen } from "@/components/dashboard/ErrorScreen";

/** Where each section of the panel lives, to send a wrong address back to the right one. */
const SECTIONS: Record<string, string> = { training: "Trening", roadmap: "Roadmapa", progress: "Postępy", simulations: "Symulacje", tutor: "Korepetytor AI", settings: "Ustawienia", subjects: "Start", recent: "Ostatnia praca" };

/** An address in the panel that leads nowhere: say so, and offer the way back to its section. */
export default function DashboardNotFound() {
  const section = usePathname().split("/")[2] ?? "";
  const label = SECTIONS[section];
  return <PanelErrorScreen title="Nie znaleziono tej strony" line="Adres mógł się zmienić albo strona została usunięta." back={label && section !== "subjects" ? { href: `/dashboard/${section}`, label: `Wróć do: ${label}` } : undefined} />;
}
