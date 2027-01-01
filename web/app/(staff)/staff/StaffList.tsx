"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { getStaff, resetStaffPassword, type StaffAccount } from "@/lib/staff";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useSession } from "@/session/SessionProvider";
import { NotLoaded } from "../NotLoaded";
import {
  ResetPasswordDialog,
  TemporaryPassword,
  type ShownPassword,
} from "../TemporaryPassword";
import styles from "../evidence/Evidence.module.css";
import { ActiveForm } from "./ActiveForm";
import { CreateForm } from "./CreateForm";
import { HandOverForm } from "./HandOverForm";

const { staff: texts } = messages;

type Action = "deactivate" | "activate" | "reset" | "handOver";

export function StaffList() {
  const { state } = useSession();
  const ownId = state.status === "signedIn" ? state.user.id : null;
  const { data: staff, error, reload, refresh } = useLoad(getStaff);
  const [open, setOpen] = useState<{ action: Action; account: StaffAccount }>();
  const [isCreating, setIsCreating] = useState(false);
  const [done, setDone] = useState<string>();
  const [shown, setShown] = useState<ShownPassword>();
  if (!staff) {
    return <NotLoaded title={texts.failed} error={error} onRetry={reload} />;
  }

  // Also after a refusal, because someone else may have changed the account.
  const onClose = () => {
    setOpen(undefined);
    setIsCreating(false);
    refresh();
  };
  const form = {
    onDone: (_result: unknown, message: string) => {
      setShown(undefined);
      setDone(message);
    },
    onClose,
  };
  const columns: Column<StaffAccount>[] = [
    {
      heading: texts.columns.name,
      cell: ({ id, fullName }) => (
        <div>
          <p>{fullName}</p>
          {id === ownId && <p>{texts.own}</p>}
        </div>
      ),
    },
    { heading: texts.columns.role, cell: ({ role }) => texts.roles[role] },
    { heading: texts.columns.phone, cell: ({ phone }) => phone },
    {
      heading: texts.columns.status,
      cell: ({ isActive }) => (isActive ? texts.active : texts.inactive),
    },
    { heading: texts.columns.jobs, cell: ({ openJobs }) => openJobs },
    {
      heading: texts.columns.actions,
      cell: (account) => (
        <div className={styles.buttons}>
          {actionsFor(account, ownId).map((action) => (
            <Button
              key={action}
              label={texts[action].open}
              aria-label={`${texts[action].open}, ${account.fullName}`}
              kind="secondary"
              onClick={() => setOpen({ action, account })}
            />
          ))}
        </div>
      ),
    },
  ];

  return (
    <>
      {shown && (
        <TemporaryPassword shown={shown} onHide={() => setShown(undefined)} />
      )}
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <SectionTitle
        title={texts.accounts(staff.length)}
        actions={
          <Button
            label={texts.create.open}
            onClick={() => setIsCreating(true)}
          />
        }
      />
      <DataTable
        caption={texts.caption}
        columns={columns}
        rows={staff}
        rowKey={({ id }) => String(id)}
      />
      {isCreating && <CreateForm {...form} />}
      {(open?.action === "activate" || open?.action === "deactivate") && (
        <ActiveForm
          {...form}
          account={open.account}
          isLastOfficer={isLastOfficer(open.account, staff)}
        />
      )}
      {open?.action === "handOver" && (
        <HandOverForm {...form} account={open.account} staff={staff} />
      )}
      {open?.action === "reset" && (
        <ResetPasswordDialog
          name={open.account.fullName}
          isAdmin={open.account.role === "ADMIN"}
          onReset={() => resetStaffPassword(open.account.id)}
          onDone={(password) => {
            setDone(undefined);
            setShown(password);
          }}
          onClose={onClose}
        />
      )}
    </>
  );
}

function actionsFor(
  { id, isActive, openJobs }: StaffAccount,
  ownId: number | null,
): Action[] {
  const handOver: Action[] = openJobs > 0 ? ["handOver"] : [];
  return id === ownId
    ? handOver
    : ["reset", ...handOver, isActive ? "deactivate" : "activate"];
}

const isActiveOfficer = ({ role, isActive }: StaffAccount) =>
  role === "OFFICER" && isActive;

function isLastOfficer(account: StaffAccount, staff: StaffAccount[]): boolean {
  return isActiveOfficer(account) && staff.filter(isActiveOfficer).length === 1;
}
