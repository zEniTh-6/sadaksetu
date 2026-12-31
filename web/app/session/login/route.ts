import type { NextRequest } from "next/server";
import { messages } from "@/messages";
import {
  backendUnreachable,
  callBackend,
  errorResponse,
} from "@/server/backend";
import {
  isStaff,
  revokeRefreshToken,
  sessionResponse,
  setRefreshToken,
} from "@/server/session";

export async function POST(request: NextRequest): Promise<Response> {
  const answer = await callBackend(request, {
    method: "POST",
    path: "/auth/login",
    body: await request.text(),
  });
  if (!answer) {
    return backendUnreachable();
  }
  const body = await answer.json();
  if (!answer.ok) {
    return Response.json(body, { status: answer.status });
  }

  const { accessToken, refreshToken, user } = body;
  if (!isStaff(user)) {
    await revokeRefreshToken(request, refreshToken);
    return errorResponse(403, messages.login.notStaff);
  }
  const response = sessionResponse(accessToken, user);
  setRefreshToken(response, refreshToken);
  return response;
}
