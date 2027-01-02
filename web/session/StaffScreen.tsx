"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ComponentProps } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Screen, type NavItem } from "@/components/Screen";
import { homePath, type User } from "@/lib/user";
import { messages } from "@/messages";
import { useSession } from "./SessionProvider";
import { useUnread } from "./UnreadProvider";

type StaffRole = "OFFICER" | "ADMIN";

const NAV: Record<StaffRole, NavItem[]> = {
  OFFICER: [
    { label: messages.queue.title, href: "/review", icon: "inbox" },
    {
      label: messages.prioritise.title,
      href: "/prioritise",
      icon: "assignment",
    },
    { label: messages.assign.title, href: "/assign", icon: "howToReg" },
    { label: messages.evidence.title, href: "/evidence", icon: "verified" },
    {
      label: messages.publishing.publicPhotos.title,
      href: "/public-photos",
      icon: "image",
    },
  ],
  ADMIN: [
    { label: messages.repairs.title, href: "/repairs", icon: "verified" },
    { label: messages.disputes.title, href: "/disputes", icon: "gavel" },
    { label: messages.rejections.title, href: "/rejections", icon: "inbox" },
    { label: messages.overview.title, href: "/overview", icon: "explore" },
    { label: messages.escalations.title, href: "/escalations", icon: "flag" },
    { label: messages.auditLog.title, href: "/audit-log", icon: "history" },
    { label: messages.staff.title, href: "/staff", icon: "badge" },
    { label: messages.contractors.title, href: "/contractors", icon: "group" },
    { label: messages.calendar.title, href: "/calendar", icon: "schedule" },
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
  // Without a role, Officers and Admins may both open the page.
  role?: StaffRole;
  // The menu item of this page, if it is not the first page of the role.
  currentHref?: string;
}

export function StaffScreen({ role, currentHref, ...screen }: Props) {
  const { signOut } = useSession();
  const { unread } = useUnread();
  const user = useStaffUser(role);
  if (!user) {
    return <SessionStatus />;
  }
  const ownRole = user.role as StaffRole;
  return (
    <Screen
      {...screen}
      nav={NAV[ownRole]}
      inbox={{ href: "/inbox", unread }}
      currentHref={currentHref ?? homePath(user)}
      account={{
        name: user.fullName,
        role: ROLE_NAMES[ownRole],
        onSignOut: () => void signOut(),
      }}
    />
  );
}

// Sends everyone else to the page they may use. The API checks the role again
// on every request.
export function useStaffUser(role?: StaffRole): User | null {
  const { state } = useSession();
  const router = useRouter();
  const user = state.status === "signedIn" ? state.user : null;
  const isAllowed = user !== null && (!role || user.role === role);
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
