import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";

/**
 * Whether the dashboard reads the CKE bank: the same switch as
 * lib/dashboard/data/source.ts `DATA_SOURCE` ("api" wherever the dashboard is on), for the
 * modules that can't import the data source without a cycle (the store,
 * papers.ts). With the bank on, a session holds official CKE tasks only.
 */
export const BANK_MODE = DASHBOARD_ENABLED;
