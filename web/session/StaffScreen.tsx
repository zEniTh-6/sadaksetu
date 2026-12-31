"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ComponentProps } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Screen, type NavItem } from "@/components/Screen";
import { homePath, type User } from "@/lib/user";
import { messages } from "@/messages";
import { useSession } from "./SessionProvider";

type StaffRole = "OFFICER" | "ADMIN";

const NAV: Record<StaffRole, NavItem[]> = {
  OFFICER: [{ label: messages.queue.title, href: "/review", icon: "inbox" }],
  ADMIN: [
    { label: messages.overview.title, href: "/overview", icon: "explore" },
  ],
};

const ROLE_NAMES: Record<StaffRole, string> = {
  OFFICER: messages.account.officer,
  ADMIN: messages.account.admin,
};

interface Props extends Pick<
  ComponentProps<typeof Screen>,
  "title" | "note" | "back" | "actions" | "children"
> {
  role: StaffRole;
}

export function StaffScreen({ role, ...screen }: Props) {
  const { signOut } = useSession();
  const user = useStaffUser(role);
  if (!user) {
    return <SessionStatus />;
  }
  return (
    <Screen
      {...screen}
      nav={NAV[role]}
      currentHref={homePath(user)}
      account={{
        name: user.fullName,
        role: ROLE_NAMES[role],
        onSignOut: () => void signOut(),
      }}
    />
  );
}

// Sends everyone else to the page they may use. The API checks the role again
// on every request.
export function useStaffUser(role: StaffRole): User | null {
  const { state } = useSession();
  const router = useRouter();
  const user = state.status === "signedIn" ? state.user : null;
  const isAllowed = user?.role === role;
  const target = user ? homePath(user) : "/login";
  const mustLeave = state.status === "signedOut" || (user && !isAllowed);

  useEffect(() => {
    if (mustLeave) {
      router.replace(target);
    }
  }, [mustLeave, target, router]);

  return isAllowed ? user : null;
}

export function SessionStatus() {
  const { state, retry } = useSession();
  return state.status === "unreachable" ? (
    <EmptyState
      kind="error"
      title={messages.errors.title}
      message={messages.errors.unreachable}
      actionLabel={messages.common.retry}
      onAction={retry}
    />
  ) : (
    <EmptyState kind="loading" title={messages.common.loading} />
  );
}
