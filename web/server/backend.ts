import type { NextRequest } from "next/server";
import { messages } from "@/messages";
import { apiUrl } from "./config";

const TIMEOUT_MS = 15_000;

interface Call {
  method: string;
  // Starts with a slash.
  path: string;
  body?: BodyInit;
  json?: unknown;
}

const FORWARDED_HEADERS = [
  "authorization",
  "content-type",
  // The API limits logins per address, so it needs the address of the browser.
  "x-forwarded-for",
];

// Only the headers listed above are sent on, so never a cookie. Returns
// undefined if the backend cannot be reached.
export async function callBackend(
  request: NextRequest,
  { method, path, body, json }: Call,
): Promise<Response | undefined> {
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = request.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }
  if (json !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(json);
  }
  try {
    const response = await fetch(apiUrl() + path, {
      method,
      headers,
      body,
      cache: "no-store",
      // Following a redirect could send the token to another address.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.status >= 300 && response.status < 400
      ? undefined
      : response;
  } catch (error) {
    if (error instanceof TypeError || error instanceof DOMException) {
      return undefined;
    }
    throw error;
  }
}

export function errorResponse(
  status: number,
  message: string,
  code?: string,
): Response {
  return Response.json({ error: { message, code } }, { status });
}

export function backendUnreachable(): Response {
  return errorResponse(502, messages.errors.unreachable);
}
