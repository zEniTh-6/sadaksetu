"use client";

import { messages } from "@/messages";
import { StaffScreen, useStaffUser } from "@/session/StaffScreen";
import { ContractorRecord } from "./ContractorRecord";

const { trackRecord, contractors, assign } = messages;

// Officers and Admins come here from different pages.
export function RecordScreen({ id }: { id: number }) {
  const role = useStaffUser()?.role;
  const isAdmin = role === "ADMIN";
  return (
    <StaffScreen
      title={trackRecord.title}
      note={trackRecord.note}
      currentHref={isAdmin ? "/contractors" : "/assign"}
      back={
        isAdmin
          ? { label: contractors.titleOf, href: `/contractors/${id}` }
          : { label: assign.title, href: "/assign" }
      }
    >
      {role && <ContractorRecord id={id} role={role} />}
    </StaffScreen>
  );
}
