import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { SectionTitle } from "@/components/SectionTitle";
import {
  endAllSessions,
  endSession,
  getSessions,
  type Session,
} from "@/lib/contractors";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { ActionDialog } from "../../ActionDialog";
import { NotLoaded } from "../../NotLoaded";
import styles from "../../evidence/Evidence.module.css";

const { sessions: texts } = messages.contractors;

interface Props {
  contractorId: number;
  onDone: (result: unknown, message: string) => void;
}

export function Sessions({ contractorId, onDone }: Props) {
  const load = useCallback(() => getSessions(contractorId), [contractorId]);
  const { data, error, reload, refresh } = useLoad(load);
  const [ending, setEnding] = useState<Session | "all">();
  const columns: Column<Session>[] = [
    {
      heading: texts.columns.lastUsed,
      cell: ({ lastUsedAt }) => formatDateTime(lastUsedAt),
    },
    {
      heading: texts.columns.started,
      cell: ({ startedAt }) => formatDateTime(startedAt),
    },
    {
      heading: texts.columns.ends,
      cell: ({ endsAt }) => formatDateTime(endsAt),
    },
    {
      heading: texts.columns.actions,
      cell: (session) => (
        <Button
          label={texts.endOne.open}
          aria-label={texts.endOne.title}
          kind="secondary"
          onClick={() => setEnding(session)}
        />
      ),
    },
  ];
  const dialog = ending === "all" ? texts.endAll : texts.endOne;
  return (
    <section className={styles.section}>
      <SectionTitle
        title={texts.title}
        note={texts.note}
        actions={
          data &&
          data.length > 0 && (
            <Button
              label={texts.endAll.open}
              kind="danger"
              onClick={() => setEnding("all")}
            />
          )
        }
      />
      {!data ? (
        <NotLoaded title={texts.failed} error={error} onRetry={reload} />
      ) : data.length === 0 ? (
        <p>{texts.empty}</p>
      ) : (
        <DataTable
          caption={texts.caption}
          columns={columns}
          rows={data}
          rowKey={({ id }) => String(id)}
        />
      )}
      {ending && (
        <ActionDialog<unknown>
          title={dialog.title}
          note={dialog.note}
          submitLabel={dialog.submit}
          danger
          doneMessage={dialog.done}
          onSubmit={() =>
            ending === "all"
              ? endAllSessions(contractorId)
              : endSession(contractorId, ending.id)
          }
          onDone={onDone}
          onClose={() => {
            setEnding(undefined);
            refresh();
          }}
        />
      )}
    </section>
  );
}
