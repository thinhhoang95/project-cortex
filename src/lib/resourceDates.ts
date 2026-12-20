import type {
  ResourceStateDelayHistogramBin,
  ResourceStateSummary,
} from "@/lib/resourceStates";
export type ResourceContextResponse = {
  selected_date: string | null;
  available_dates: string[];
  manifest_path: string | null;
  generation: number;
  resolved_paths: Record<string, string> | null;
  /** The draft whose planner routes are the traffic of the server; null or absent for the filed traffic. */
  traffic_plan?: string | null;
  traffic_label?: string | null;
  delay_histogram_bins?: ResourceStateDelayHistogramBin[];
  selected_state_id?: string | null;
  head_state_id?: string | null;
  state_zero_id?: string | null;
  num_states?: number;
  state_history_generation?: number;
  states?: ResourceStateSummary[];
  status?: string;
};

export type ResourceDateStatus = "ready" | "unavailable";

export type ResourceDateAvailability = {
  date: string;
  status: ResourceDateStatus;
  isActive: boolean;
};

export function isIsoDateString(value: string | null | undefined): value is string {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? "").trim());
}

export function formatResourceDateForDisplay(date: string | null | undefined): string {
  if (!isIsoDateString(date)) return "Select Date";
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "long",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function getDateDisplayParts(date: string | null | undefined): {
  dow: string;
  month: string;
  day: string;
  year: string;
} {
  if (!isIsoDateString(date)) {
    return { dow: "N/A", month: "SELECT", day: "--", year: "----" };
  }
  const parsed = new Date(`${date}T00:00:00Z`);
  const formatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "long",
    day: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  });
  const parts = formatter.formatToParts(parsed);
  const lookup = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    dow: lookup("weekday").toUpperCase(),
    month: lookup("month").toUpperCase(),
    day: lookup("day").padStart(2, "0"),
    year: lookup("year"),
  };
}

/** The dates of the server's resource manifest. All data of a day comes from there. */
export function listResourceDates(
  context: ResourceContextResponse | null,
  selectedDate: string | null | undefined,
): ResourceDateAvailability[] {
  const activeDate = selectedDate ?? context?.selected_date ?? null;
  return Array.from(new Set((context?.available_dates ?? []).filter(isIsoDateString)))
    .sort()
    .map((date) => ({ date, status: "ready", isActive: activeDate === date }));
}

export function isResourceDateReady(
  date: string | null | undefined,
  context: ResourceContextResponse | null,
): boolean {
  return isIsoDateString(date) && listResourceDates(context, date).some((entry) => entry.date === date);
}
