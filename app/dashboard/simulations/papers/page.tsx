import { redirect } from "next/navigation";

/** The papers moved onto Symulacje itself; old links land there. */
export default function PapersPage() {
  redirect("/dashboard/simulations");
}
