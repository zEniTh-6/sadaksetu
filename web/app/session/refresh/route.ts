import { NextResponse, type NextRequest } from "next/server";
import { messages } from "@/messages";
import { backendUnreachable, callBackend } from "@/server/backend";
import {
  clearRefreshToken,
  isStaff,
  readRefreshToken,
  sessionResponse,
} from "@/server/session";

export async function POST(request: NextRequest): Promise<Response> {
  const refreshToken = readRefreshToken(request);
  if (!refreshToken) {
    return loginRequired();
  }
  const answer = await callBackend(request, {
    method: "POST",
    path: "/auth/refresh",
    json: { refreshToken },
  });
  if (!answer || answer.status >= 500) {
    return backendUnreachable();
  }
  if (!answer.ok) {
    return loginRequired();
  }
  const { accessToken, user } = await answer.json();
  return isStaff(user) ? sessionResponse(accessToken, user) : loginRequired();
}

function loginRequired(): NextResponse {
  const response = NextResponse.json(
    { error: { message: messages.errors.loginRequired } },
    { status: 401 },
  );
  clearRefreshToken(response);
  return response;
}
