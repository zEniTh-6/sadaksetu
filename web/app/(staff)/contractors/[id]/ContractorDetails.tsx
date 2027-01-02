"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import {
  changeContractor,
  getContractors,
  resetContractorPassword,
  type ContractorAccount,
} from "@/lib/contractors";
import { jobQuery } from "@/lib/overview";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { ActionDialog } from "../../ActionDialog";
import { NotLoaded } from "../../NotLoaded";
import {
  ResetPasswordDialog,
  TemporaryPassword,
  type ShownPassword,
} from "../../TemporaryPassword";
import styles from "../../evidence/Evidence.module.css";
import { EditForm } from "./EditForm";
import { Sessions } from "./Sessions";

const { contractors: texts, staff, trackRecord } = messages;

export function ContractorDetails({ id }: { id: number }) {
  const load = useCallback(
    async () => (await getContractors()).find((own) => own.id === id) ?? null,
    [id],
  );
  const { data: contractor, error, reload, refresh } = useLoad(load);
  const [open, setOpen] = useState<"edit" | "active" | "reset">();
  const [done, setDone] = useState<string>();
  const [shown, setShown] = useState<ShownPassword>();
  // A new password or a deactivated account has no sessions anymore.
  const [changes, setChanges] = useState(0);
  if (contractor === undefined) {
    return <NotLoaded title={texts.failed} error={error} onRetry={reload} />;
  }
  if (!contractor) {
    return <EmptyState title={texts.notFound} />;
  }

  const onClose = () => {
    setOpen(undefined);
    setChanges(changes + 1);
    refresh();
  };
  const onDone = (_result: unknown, message: string) => {
    setShown(undefined);
    setDone(message);
  };
  const { companyName, isActive, openJobs } = contractor;
  const activeTexts = isActive ? texts.deactivate : texts.activate;
  return (
    <div className={styles.page}>
      {shown && (
        <TemporaryPassword shown={shown} onHide={() => setShown(undefined)} />
      )}
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <Card>
        <div className={styles.section}>
          <SectionTitle title={companyName} />
          <Facts contractor={contractor} />
          {isActive && openJobs > 0 && (
            <Message
              kind="info"
              title={texts.hasJobs}
              message={texts.hasJobsNote}
            />
          )}
          <div className={styles.buttons}>
            <Button label={texts.edit.open} onClick={() => setOpen("edit")} />
            <Button
              label={staff.reset.open}
              kind="secondary"
              onClick={() => setOpen("reset")}
            />
            <Button
              label={activeTexts.open}
              kind={isActive ? "danger" : "secondary"}
              disabled={isActive && openJobs > 0}
              onClick={() => setOpen("active")}
            />
          </div>
        </div>
      </Card>
      <Sessions key={changes} contractorId={id} onDone={onDone} />
      {open === "edit" && (
        <EditForm contractor={contractor} onDone={onDone} onClose={onClose} />
      )}
      {open === "active" && (
        <ActionDialog<unknown>
          title={activeTexts.title(companyName)}
          note={activeTexts.note}
          submitLabel={activeTexts.submit}
          danger={isActive}
          doneMessage={activeTexts.done}
          onSubmit={() => changeContractor(id, { isActive: !isActive })}
          onDone={onDone}
          onClose={onClose}
        />
      )}
      {open === "reset" && (
        <ResetPasswordDialog
          name={contractor.account.fullName}
          onReset={() => resetContractorPassword(id)}
          onDone={(password) => {
            setDone(undefined);
            setShown(password);
          }}
          onClose={onClose}
        />
      )}
    </div>
  );
}

function Facts({ contractor }: { contractor: ContractorAccount }) {
  const { id, contactPhone, isActive, openJobs, account } = contractor;
  return (
    <div className={styles.columns}>
      <div className={styles.section}>
        <Detail label={texts.status}>
          {isActive ? texts.active : texts.inactive}
        </Detail>
        <Detail label={texts.contactPhoneLabel}>
          {contactPhone ?? texts.noPhone}
        </Detail>
      </div>
      <div className={styles.section}>
        <Detail label={texts.account}>
          <p>{account.fullName}</p>
          <p>{account.phone}</p>
        </Detail>
        <Detail label={texts.jobs}>
          <p>{openJobs}</p>
          {openJobs > 0 && (
            <Link
              href={`/overview/jobs?${jobQuery({ list: "OPEN", contractor: id })}`}
              className={styles.strong}
            >
              {texts.seeJobs}
            </Link>
          )}
          <p>
            <Link href={`/contractors/${id}/record`} className={styles.strong}>
              {trackRecord.title}
            </Link>
          </p>
        </Detail>
      </div>
    </div>
  );
}
