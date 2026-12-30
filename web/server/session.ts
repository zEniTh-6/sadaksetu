import { NextResponse, type NextRequest } from "next/server";
import type { User } from "@/lib/user";
import { callBackend } from "./backend";

const COOKIE = "sadaksetu_refresh";

export function readRefreshToken(request: NextRequest): string | undefined {
  return request.cookies.get(COOKIE)?.value || undefined;
}

// Without an expiry date the browser drops the cookie when it is closed.
export function setRefreshToken(response: NextResponse, token: string): void {
  response.cookies.set(COOKIE, token, cookieOptions());
}

export function clearRefreshToken(response: NextResponse): void {
  response.cookies.set(COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/session",
  } as const;
}

export function revokeRefreshToken(
  request: NextRequest,
  refreshToken: string,
): Promise<Response | undefined> {
  return callBackend(request, {
    method: "POST",
    path: "/auth/logout",
    json: { refreshToken },
  });
}

export function isStaff(user: User): boolean {
  return user.role === "OFFICER" || user.role === "ADMIN";
}

export function sessionResponse(accessToken: string, user: User): NextResponse {
  return NextResponse.json(
    { accessToken, user },
    { headers: { "Cache-Control": "no-store" } },
  );
}
