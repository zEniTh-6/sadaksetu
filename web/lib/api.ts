import { messages } from "@/messages";
import type { User } from "./user";

interface Session {
  accessToken: string;
  user: User;
}

export class ApiError extends Error {
  // 0 means that the server could not be reached.
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

// In memory only, so it is gone after a reload and no script can read it from
// the browser's storage.
let session: Session | null = null;
let refreshing: Promise<Session | null> | null = null;
let onSignedOut: () => void = () => {};

export function whenSignedOut(listener: () => void): void {
  onSignedOut = listener;
}

export async function signIn(phone: string, password: string): Promise<User> {
  const response = await send("/session/login", jsonBody({ phone, password }));
  session = (await readJson(response)) as Session;
  return session.user;
}

// Uses the cookie of an earlier login. Returns null if there is none.
export async function restoreSession(): Promise<User | null> {
  return (await refreshSession())?.user ?? null;
}

export async function signOut(): Promise<void> {
  session = null;
  refreshing = null;
  try {
    await send("/session/logout", { method: "POST" });
  } catch {
    // The page is signed out in any case.
  }
}

export async function getJson<T>(path: string): Promise<T> {
  return (await readJson(await sendWithToken(path))) as T;
}

export async function postJson<T>(path: string, body: object = {}): Promise<T> {
  return (await readJson(await sendWithToken(path, jsonBody(body)))) as T;
}

export async function changeJson<T>(
  method: "PATCH" | "PUT",
  path: string,
  body: object,
): Promise<T> {
  const response = await sendWithToken(path, { ...jsonBody(body), method });
  return (await readJson(response)) as T;
}

export async function deleteEntry(path: string): Promise<void> {
  await readJson(await sendWithToken(path, { method: "DELETE" }));
}

export async function getPhoto(path: string): Promise<Blob> {
  return readFile(await sendWithToken(path));
}

export async function postForFile(path: string, body: object): Promise<Blob> {
  return readFile(await sendWithToken(path, jsonBody(body)));
}

async function readFile(response: Response): Promise<Blob> {
  if (!response.ok) {
    await readJson(response);
  }
  return response.blob();
}

async function sendWithToken(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const used = session;
  const response = used
    ? await send(`/api${path}`, withToken(init, used))
    : undefined;
  if (response && response.status !== 401) {
    return response;
  }
  // The API refuses an expired token before it does anything, so sending the
  // request again is safe.
  const renewed =
    session && session !== used ? session : await refreshSession();
  if (!renewed) {
    onSignedOut();
    throw new ApiError(401, messages.errors.loginRequired);
  }
  return send(`/api${path}`, withToken(init, renewed));
}

function refreshSession(): Promise<Session | null> {
  if (!refreshing) {
    const current = requestSession().then((renewed) => {
      // Signed out in the meantime.
      if (refreshing !== current) {
        return null;
      }
      session = renewed;
      return renewed;
    });
    refreshing = current;
    const finish = () => {
      if (refreshing === current) {
        refreshing = null;
      }
    };
    current.then(finish, finish);
  }
  return refreshing;
}

async function requestSession(): Promise<Session | null> {
  const response = await send("/session/refresh", { method: "POST" });
  return response.status === 401
    ? null
    : ((await readJson(response)) as Session);
}

function withToken(init: RequestInit, { accessToken }: Session): RequestInit {
  return {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
  };
}

function jsonBody(body: object): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new ApiError(0, messages.errors.unreachable);
  }
}

async function readJson(response: Response): Promise<unknown> {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.message ?? messages.errors.unexpected,
      body?.error?.code,
    );
  }
  return body;
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : messages.errors.unexpected;
}
