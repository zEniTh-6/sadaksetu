import {
  clearSession,
  currentSession,
  saveSession,
  type Session,
} from "../session/session";
import { callOpenApi } from "./client";

export interface NewCitizen {
  fullName: string;
  phone: string;
  password: string;
  privacyNoticeVersion: string;
}

export async function signIn(phone: string, password: string): Promise<void> {
  await saveSession(
    await callOpenApi<Session>("/auth/login", { phone, password }),
  );
}

export async function register(citizen: NewCitizen): Promise<void> {
  await callOpenApi("/auth/register", citizen);
}

export async function signOut(): Promise<void> {
  const session = currentSession();
  await clearSession();
  if (session) {
    // Without a connection, the login on the server ends by itself later.
    await callOpenApi("/auth/logout", {
      refreshToken: session.refreshToken,
    }).catch(() => undefined);
  }
}
