"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { getContractors, type ContractorAccount } from "@/lib/contractors";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { NotLoaded } from "../NotLoaded";
import { CreateForm } from "./CreateForm";

const { contractors: texts } = messages;

const COLUMNS: Column<ContractorAccount>[] = [
  {
    heading: texts.columns.company,
    cell: ({ companyName }) => companyName,
  },
  {
    heading: texts.columns.contactPhone,
    cell: ({ contactPhone }) => contactPhone ?? texts.noPhone,
  },
  {
    heading: texts.columns.account,
    cell: ({ account }) => (
      <>
        <p>{account.fullName}</p>
        <p>{account.phone}</p>
      </>
    ),
  },
  { heading: texts.columns.jobs, cell: ({ openJobs }) => openJobs },
  {
    heading: texts.columns.status,
    cell: ({ isActive }) => (isActive ? texts.active : texts.inactive),
  },
];

const hrefOf = ({ id }: ContractorAccount) => `/contractors/${id}`;

export function ContractorList() {
  const router = useRouter();
  const { data, error, reload, refresh } = useLoad(getContractors);
  const [isCreating, setIsCreating] = useState(false);
  const [done, setDone] = useState<string>();
  if (!data) {
    return <NotLoaded title={texts.failed} error={error} onRetry={reload} />;
  }
  return (
    <>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <SectionTitle
        title={texts.companies(data.length)}
        actions={
          <Button
            label={texts.create.open}
            onClick={() => setIsCreating(true)}
          />
        }
      />
      {data.length === 0 ? (
        <EmptyState title={texts.empty} message={texts.emptyNote} />
      ) : (
        <DataTable
          caption={texts.caption}
          columns={COLUMNS}
          rows={data}
          rowKey={({ id }) => String(id)}
          rowHref={hrefOf}
          onSelect={(contractor) => router.push(hrefOf(contractor))}
        />
      )}
      {isCreating && (
        <CreateForm
          onDone={(_result, message) => setDone(message)}
          onClose={() => {
            setIsCreating(false);
            refresh();
          }}
        />
      )}
    </>
  );
}
