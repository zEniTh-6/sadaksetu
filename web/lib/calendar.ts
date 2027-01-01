import type { CalendarPeriod } from "./assignments";
import { changeJson, deleteEntry, getJson, postJson } from "./api";

export interface EditablePeriod extends CalendarPeriod {
  // Only for RESTRICTED, because a holiday counts for every job.
  appliesToHigh: boolean;
}

export type PeriodDetails = Omit<EditablePeriod, "id">;

export async function getPeriods(): Promise<EditablePeriod[]> {
  return (await getJson<{ periods: EditablePeriod[] }>("/admin/calendar"))
    .periods;
}

export const addPeriod = (period: PeriodDetails) =>
  postJson("/admin/calendar", period);

export const changePeriod = (id: number, period: PeriodDetails) =>
  changeJson("PUT", `/admin/calendar/${id}`, period);

export const deletePeriod = (id: number) =>
  deleteEntry(`/admin/calendar/${id}`);
