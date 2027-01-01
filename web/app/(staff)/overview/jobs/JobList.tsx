"use client";

import { useCallback } from "react";
import { EmptyState } from "@/components/EmptyState";
import { SectionTitle } from "@/components/SectionTitle";
import { getJobList, type JobFilter } from "@/lib/overview";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useRefresh } from "@/session/UnreadProvider";
import { NotLoaded } from "../../NotLoaded";
import { RefreshButton } from "../../RefreshButton";
import { JobTable } from "../JobTable";

const { lists } = messages;

export function JobList({ list, officer, contractor }: JobFilter) {
  const load = useCallback(
    () => getJobList({ list, officer, contractor }),
    [list, officer, contractor],
  );
  const { data, error, reload, refresh } = useLoad(load);
  useRefresh(refresh);
  if (!data) {
    return <NotLoaded title={lists.failed} error={error} onRetry={reload} />;
  }
  const [first] = data;
  const name =
    (officer && first?.officer.fullName) ||
    (contractor && first?.contractor.companyName);
  const total = lists.jobs(data.length);
  return (
    <>
      <SectionTitle
        title={name ? lists.of(name, total) : total}
        actions={<RefreshButton onClick={reload} />}
      />
      {data.length === 0 ? (
        <EmptyState title={lists.empty} message={lists.emptyNote} />
      ) : (
        <JobTable caption={lists.jobTitles[list]} jobs={data} />
      )}
    </>
  );
}
