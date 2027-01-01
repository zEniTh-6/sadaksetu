import { changeJson, getJson, postJson } from "./api";

export interface ContractorAccount {
  id: number;
  companyName: string;
  contactPhone: string | null;
  isActive: boolean;
  openJobs: number;
  account: { id: number; fullName: string; phone: string };
}

export interface NewContractor {
  companyName: string;
  contactPhone?: string;
  fullName: string;
  phone: string;
  password: string;
}

export interface Session {
  id: number;
  startedAt: string;
  lastUsedAt: string;
  endsAt: string;
}

export async function getContractors(): Promise<ContractorAccount[]> {
  const { contractors } = await getJson<{ contractors: ContractorAccount[] }>(
    "/admin/contractors",
  );
  return contractors;
}

export const createContractor = (contractor: NewContractor) =>
  postJson("/admin/contractors", contractor);

export const changeContractor = (
  id: number,
  change: Partial<
    Pick<ContractorAccount, "companyName" | "contactPhone" | "isActive">
  >,
) => changeJson("PATCH", `/admin/contractors/${id}`, change);

export async function resetContractorPassword(id: number): Promise<string> {
  const { temporaryPassword } = await postJson<{ temporaryPassword: string }>(
    `/admin/contractors/${id}/reset-password`,
  );
  return temporaryPassword;
}

export async function getSessions(id: number): Promise<Session[]> {
  const { sessions } = await getJson<{ sessions: Session[] }>(
    `/admin/contractors/${id}/sessions`,
  );
  return sessions;
}

export const endSession = (id: number, sessionId: number) =>
  postJson(`/admin/contractors/${id}/sessions/${sessionId}/end`);

export const endAllSessions = (id: number) =>
  postJson(`/admin/contractors/${id}/sessions/end-all`);
