import { NextResponse, type NextRequest } from "next/server";
import {
  clearRefreshToken,
  readRefreshToken,
  revokeRefreshToken,
} from "@/server/session";

// Clears the cookie even if the backend cannot be reached.
export async function POST(request: NextRequest): Promise<Response> {
  const refreshToken = readRefreshToken(request);
  if (refreshToken) {
    await revokeRefreshToken(request, refreshToken);
  }
  const response = new NextResponse(null, { status: 204 });
  clearRefreshToken(response);
  return response;
}
