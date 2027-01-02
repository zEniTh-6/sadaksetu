import * as SecureStore from "expo-secure-store";
import { useSyncExternalStore } from "react";
import { deleteSavedFiles } from "./savedFiles";

export type Role = "CITIZEN" | "CONTRACTOR" | "OFFICER" | "ADMIN";

export interface User {
  id: number;
  role: Role;
  fullName: string;
  phone: string;
}

export interface Session {
  user: User;
  accessToken: string;
  refreshToken: string;
}

const KEY = "session";

// undefined until the stored session has been read.
let current: Session | null | undefined;
const listeners = new Set<() => void>();

function change(session: Session | null): void {
  current = session;
  listeners.forEach((listener) => listener());
}

export async function loadSession(): Promise<void> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    change(stored ? (JSON.parse(stored) as Session) : null);
  } catch {
    // Android cannot always read a value back, for example after a restore on
    // another phone. Signing in again fixes it.
    change(null);
  }
}

export function currentSession(): Session | null | undefined {
  return current;
}

export async function saveSession(session: Session): Promise<void> {
  const { id, role, fullName, phone } = session.user;
  const kept = { ...session, user: { id, role, fullName, phone } };
  change(kept);
  await SecureStore.setItemAsync(KEY, JSON.stringify(kept));
}

export async function clearSession(): Promise<void> {
  change(null);
  deleteSavedFiles();
  await SecureStore.deleteItemAsync(KEY);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSession(): Session | null | undefined {
  return useSyncExternalStore(subscribe, currentSession, currentSession);
}
