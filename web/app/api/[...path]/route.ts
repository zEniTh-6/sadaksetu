import type { NextRequest } from "next/server";
import { messages } from "@/messages";
import {
  backendUnreachable,
  callBackend,
  errorResponse,
} from "@/server/backend";

// Not /auth, because its answers hold the refresh token.
const FORWARDED_PATHS = ["issues", "officer", "me"];
// Only the /admin addresses that a page needs.
const FORWARDED_ADMIN_PATHS = [
  "repairs",
  "disputes",
  "rejections",
  "overview",
  "issues",
  "jobs",
  "escalations",
  "audit-log",
  "users",
  "contractors",
  "causes",
  "calendar",
];
const RETURNED_HEADERS = ["content-type", "cache-control", "retry-after"];

async function forward(
  request: NextRequest,
  { params }: RouteContext<"/api/[...path]">,
): Promise<Response> {
  const { path } = await params;
  const isForwarded =
    FORWARDED_PATHS.includes(path[0]) ||
    (path[0] === "admin" && FORWARDED_ADMIN_PATHS.includes(path[1]));
  if (!isForwarded || path.some((part) => part === "." || part === "..")) {
    return errorResponse(404, messages.errors.notFound);
  }

  const answer = await callBackend(request, {
    method: request.method,
    path: `/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`,
    body: request.method === "GET" ? undefined : await request.arrayBuffer(),
  });
  if (!answer) {
    return backendUnreachable();
  }
  const headers = new Headers();
  for (const name of RETURNED_HEADERS) {
    const value = answer.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }
  return new Response(answer.body, { status: answer.status, headers });
}

export {
  forward as GET,
  forward as POST,
  forward as PATCH,
  forward as PUT,
  forward as DELETE,
};
