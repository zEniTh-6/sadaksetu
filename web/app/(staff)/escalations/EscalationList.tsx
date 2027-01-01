"use client";

import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { SectionTitle } from "@/components/SectionTitle";
import { Tabs } from "@/components/Tabs";
import { getEscalations } from "@/lib/escalations";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useRefresh } from "@/session/UnreadProvider";
import { NotLoaded } from "../NotLoaded";
import { RefreshButton } from "../RefreshButton";
import { JobTable } from "../overview/JobTable";

const { escalations } = messages;

type Show = "overdue" | "paused";

export function EscalationList({ first = "overdue" }: { first?: Show }) {
  const [show, setShow] = useState<Show>(first);
  const { data, error, reload, refresh } = useLoad(getEscalations);
  useRefresh(refresh);
  const isPaused = show === "paused";
  const jobs = data?.[show];
  return (
    <>
      <Tabs
        label={escalations.show}
        tabs={[
          { key: "overdue", label: escalations.overdue },
          { key: "paused", label: escalations.paused },
        ]}
        selected={show}
        onSelect={setShow}
      />
      {!jobs ? (
        <NotLoaded
          title={escalations.listFailed}
          error={error}
          onRetry={reload}
        />
      ) : (
        <>
          <SectionTitle
            title={
              isPaused
                ? escalations.onPause(jobs.length)
                : escalations.escalated(jobs.length)
            }
            actions={<RefreshButton onClick={reload} />}
          />
          {jobs.length === 0 ? (
            <EmptyState
              title={isPaused ? escalations.emptyPaused : escalations.empty}
              message={isPaused ? undefined : escalations.emptyNote}
            />
          ) : (
            <JobTable caption={escalations.caption} jobs={jobs} />
          )}
        </>
      )}
    </>
  );
}
