"use client";

import { useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { deletePeriod, getPeriods, type EditablePeriod } from "@/lib/calendar";
import { formatDay } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { ActionDialog } from "../ActionDialog";
import { NotLoaded } from "../NotLoaded";
import styles from "../evidence/Evidence.module.css";
import { effectOf, PeriodForm } from "./PeriodForm";

const { assign, calendar } = messages;

export function PeriodList() {
  const { data, error, reload, refresh } = useLoad(getPeriods);
  const [editing, setEditing] = useState<EditablePeriod | "new">();
  const [deleting, setDeleting] = useState<EditablePeriod>();
  const [done, setDone] = useState<string>();
  if (!data) {
    return <NotLoaded title={calendar.failed} error={error} onRetry={reload} />;
  }

  const form = {
    onDone: (_result: unknown, message: string) => setDone(message),
    onClose: () => {
      setEditing(undefined);
      setDeleting(undefined);
      refresh();
    },
  };
  const columns: Column<EditablePeriod>[] = [
    { heading: calendar.columns.name, cell: ({ name }) => name },
    {
      heading: calendar.columns.days,
      cell: ({ firstDay, lastDay }) =>
        firstDay === lastDay
          ? formatDay(firstDay)
          : assign.period(formatDay(firstDay), formatDay(lastDay)),
    },
    {
      heading: calendar.columns.type,
      cell: (period) => calendar.types[effectOf(period)],
    },
    {
      heading: calendar.columns.actions,
      cell: (period) => (
        <div className={styles.buttons}>
          <Button
            label={calendar.edit.open}
            aria-label={`${calendar.edit.open}, ${period.name}`}
            kind="secondary"
            onClick={() => setEditing(period)}
          />
          <Button
            label={calendar.remove.open}
            aria-label={`${calendar.remove.open}, ${period.name}`}
            kind="secondary"
            onClick={() => setDeleting(period)}
          />
        </div>
      ),
    },
  ];
  return (
    <>
      <Message
        kind="info"
        icon="schedule"
        title={calendar.fixed}
        message={calendar.fixedNote}
      />
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <SectionTitle
        title={calendar.periods(data.length)}
        actions={
          <Button label={calendar.add.open} onClick={() => setEditing("new")} />
        }
      />
      {data.length === 0 ? (
        <EmptyState title={calendar.empty} message={calendar.emptyNote} />
      ) : (
        <DataTable
          caption={calendar.caption}
          columns={columns}
          rows={data}
          rowKey={({ id }) => String(id)}
        />
      )}
      {editing && (
        <PeriodForm
          {...form}
          period={editing === "new" ? undefined : editing}
        />
      )}
      {deleting && (
        <ActionDialog<unknown>
          {...form}
          title={calendar.remove.title(deleting.name)}
          note={`${calendar.remove.note} ${calendar.fixed}.`}
          submitLabel={calendar.remove.submit}
          danger
          doneMessage={calendar.remove.done}
          onSubmit={() => deletePeriod(deleting.id)}
        />
      )}
    </>
  );
}
