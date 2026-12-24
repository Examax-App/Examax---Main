import { SettingsSkeleton } from "@/components/dashboard/SettingsSkeleton";
import { RouteLoading } from "@/components/dashboard/RouteLoading";

/** Shown the moment the route changes (C10, 2026-11-21): the sidebar stays; Ustawienia's own shape since E9b. */
export default function Loading() {
  return <RouteLoading><SettingsSkeleton /></RouteLoading>;
}
