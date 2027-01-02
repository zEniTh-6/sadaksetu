import { config } from "../config";
import { NotSavedError } from "../lib/notSaved";
import { clearSession, currentSession, saveSession } from "../session/session";

const TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;

export type ErrorCode =
  | "OUTSIDE_CITY"
  | "PHOTO_INVALID"
  | "PHOTO_TOO_LARGE"
  | "TOO_MANY_REPORTS"
  | "ACCOUNT_DISABLED"
  | "ISSUE_CHANGED"
  | "ISSUE_CLOSED";

export class ApiError extends Error {
  constructor(
    // 0 when no answer arrived.
    readonly status: number,
    message: string,
    readonly code?: ErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

interface Request {
  method?: "GET" | "POST" | "PUT";
  json?: object;
  form?: FormData;
}

export async function callApi<T>(
  path: string,
  request: Request = {},
): Promise<T> {
  const session = currentSession();
  const response = await send(path, request, session?.accessToken);
  if (response.status !== 401 || !session) {
    return read<T>(response);
  }
  const accessToken = await renewAccessToken();
  return read<T>(await send(path, request, accessToken));
}

export async function callOpenApi<T>(path: string, json: object): Promise<T> {
  return read<T>(await send(path, { method: "POST", json }));
}

let renewal: Promise<string> | undefined;

// Requests that fail at the same moment share one renewal.
export function renewAccessToken(): Promise<string> {
  renewal ??= requestAccessToken().finally(() => {
    renewal = undefined;
  });
  return renewal;
}

async function requestAccessToken(): Promise<string> {
  const session = currentSession();
  if (!session) {
    throw new ApiError(401, "Sign in again.");
  }
  try {
    const { accessToken } = await callOpenApi<{ accessToken: string }>(
      "/auth/refresh",
      { refreshToken: session.refreshToken },
    );
    // The person may have signed out in the meantime.
    if (currentSession()?.refreshToken === session.refreshToken) {
      await saveSession({ ...session, accessToken });
    }
    return accessToken;
  } catch (error) {
    if (
      error instanceof ApiError &&
      (error.status === 401 || error.status === 403) &&
      currentSession()?.refreshToken === session.refreshToken
    ) {
      await clearSession();
    }
    throw error;
  }
}

async function send(
  path: string,
  { method = "GET", json, form }: Request,
  accessToken?: string,
): Promise<Response> {
  const abort = new AbortController();
  const timer = setTimeout(
    () => abort.abort(),
    form ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS,
  );
  const headers: Record<string, string> = {};
  if (json) {
    headers["Content-Type"] = "application/json";
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  try {
    return await fetch(config.apiUrl + path, {
      method,
      headers,
      body: json ? JSON.stringify(json) : form,
      signal: abort.signal,
    });
  } catch {
    throw new ApiError(
      0,
      "SadakSetu could not be reached. Check your internet connection.",
    );
  } finally {
    clearTimeout(timer);
  }
}

async function read<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    const { message, code } = body?.error ?? {};
    throw new ApiError(
      response.status,
      response.status < 500 && message
        ? message
        : "Something went wrong on our side. Try again in a few minutes.",
      code,
      Number(response.headers?.get("Retry-After")) || undefined,
    );
  }
  return body as T;
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError || error instanceof NotSavedError
    ? error.message
    : "Something went wrong. Try again.";
}
