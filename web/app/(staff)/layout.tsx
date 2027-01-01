import { connection } from "next/server";
import type { ReactNode } from "react";
import { sessionIdleMinutes } from "@/server/config";
import { SessionProvider } from "@/session/SessionProvider";
import { UnreadProvider } from "@/session/UnreadProvider";

export default async function StaffLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Read the settings when the page is opened, not during the build.
  await connection();
  return (
    <SessionProvider idleMinutes={sessionIdleMinutes()}>
      <UnreadProvider>{children}</UnreadProvider>
    </SessionProvider>
  );
}
