import { changeJson, getJson, postJson } from "./api";

export type StaffRole = "OFFICER" | "ADMIN";

export interface StaffAccount {
  id: number;
  role: StaffRole;
  fullName: string;
  phone: string;
  isActive: boolean;
  openJobs: number;
}

export interface NewStaffAccount {
  role: StaffRole;
  fullName: string;
  phone: string;
  password: string;
}

export async function getStaff(): Promise<StaffAccount[]> {
  return (await getJson<{ staff: StaffAccount[] }>("/admin/users")).staff;
}

export const createStaffAccount = (account: NewStaffAccount) =>
  postJson("/admin/users", account);

export const setStaffActive = (id: number, isActive: boolean) =>
  changeJson("PATCH", `/admin/users/${id}`, { isActive });

// Returns the temporary password, which the API cannot show a second time.
export async function resetStaffPassword(id: number): Promise<string> {
  const { temporaryPassword } = await postJson<{ temporaryPassword: string }>(
    `/admin/users/${id}/reset-password`,
  );
  return temporaryPassword;
}

export const handOverJobs = (id: number, officerId: number, reason: string) =>
  postJson(`/admin/users/${id}/hand-over`, { officerId, reason });
