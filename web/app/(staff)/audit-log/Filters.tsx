import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DateField } from "@/components/DateField";
import { SectionTitle } from "@/components/SectionTitle";
import { SelectField } from "@/components/SelectField";
import { TextField } from "@/components/TextField";
import type { ActorRole, AuditAction, AuditFilter } from "@/lib/auditLog";
import { getContractors } from "@/lib/contractors";
import { issueReference } from "@/lib/issues";
import { getStaff } from "@/lib/staff";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import evidence from "../evidence/Evidence.module.css";
import styles from "./Filters.module.css";

const { auditLog } = messages;

interface Draft {
  from: string;
  to: string;
  person: string;
  citizen: string;
  role: ActorRole | "";
  action: AuditAction | "";
  issue: string;
}

const EMPTY: Draft = {
  from: "",
  to: "",
  person: "",
  citizen: "",
  role: "",
  action: "",
  issue: "",
};

interface Props {
  issueId?: number;
  onApply: (filter: AuditFilter) => void;
}

// The keys start with a letter, because an object puts number keys first and
// the names would lose their order.
async function findPeople(): Promise<Record<string, string>> {
  const [staff, contractors] = await Promise.all([
    getStaff(),
    getContractors(),
  ]);
  return Object.fromEntries([
    ...staff.map(({ id, fullName }) => [`p${id}`, fullName]),
    ...contractors.map(({ account, companyName }) => [
      `p${account.id}`,
      `${companyName} (${auditLog.roles.CONTRACTOR})`,
    ]),
  ]);
}

const readNumber = (text: string) =>
  /^(?:SMKC-)?0*([1-9]\d{0,11})$/i.exec(text.trim())?.[1];

function check({ from, to, person, citizen, issue }: Draft) {
  return {
    to: from && to && to < from ? auditLog.dayWrong : undefined,
    citizen:
      citizen && !/^[1-9]\d{0,11}$/.test(citizen.trim())
        ? auditLog.numberWrong
        : citizen && person
          ? auditLog.personOrCitizen
          : undefined,
    issue: issue && !readNumber(issue) ? auditLog.numberWrong : undefined,
  };
}

function toFilter(draft: Draft): AuditFilter {
  const filter = {
    ...draft,
    person: draft.person.slice(1),
    citizen: draft.citizen.trim(),
    issue: readNumber(draft.issue),
  };
  return Object.fromEntries(
    Object.entries(filter).filter(([, value]) => value),
  );
}

export function Filters({ issueId, onApply }: Props) {
  const [draft, setDraft] = useState<Draft>({
    ...EMPTY,
    issue: issueId === undefined ? "" : issueReference(issueId),
  });
  const [isChecked, setIsChecked] = useState(false);
  const { data: people } = useLoad(findPeople);
  const errors = check(draft);
  const change = (values: Partial<Draft>) => setDraft({ ...draft, ...values });

  function apply(chosen: Draft) {
    setIsChecked(true);
    if (Object.values(check(chosen)).every((error) => !error)) {
      onApply(toFilter(chosen));
    }
  }

  return (
    <Card>
      <form
        className={evidence.section}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <SectionTitle title={auditLog.filters} note={auditLog.daysNote} />
        <div className={styles.fields}>
          <DateField
            label={auditLog.from}
            required={false}
            value={draft.from}
            onChange={(from) => change({ from })}
          />
          <DateField
            label={auditLog.to}
            required={false}
            value={draft.to}
            onChange={(to) => change({ to })}
            error={isChecked ? errors.to : undefined}
          />
          <SelectField
            label={auditLog.person}
            required={false}
            placeholder={auditLog.everyone}
            options={people ?? {}}
            value={draft.person}
            onChange={(person) => change({ person })}
          />
          <TextField
            label={auditLog.citizen}
            hint={auditLog.citizenHint}
            value={draft.citizen}
            onChange={(citizen) => change({ citizen })}
            error={isChecked ? errors.citizen : undefined}
          />
          <SelectField
            label={auditLog.role}
            required={false}
            placeholder={auditLog.allRoles}
            options={auditLog.roles}
            value={draft.role}
            onChange={(role) => change({ role })}
          />
          <SelectField
            label={auditLog.action}
            required={false}
            placeholder={auditLog.allActions}
            options={auditLog.actions}
            value={draft.action}
            onChange={(action) => change({ action })}
          />
          <TextField
            label={auditLog.issue}
            hint={auditLog.issueHint}
            value={draft.issue}
            onChange={(issue) => change({ issue })}
            error={isChecked ? errors.issue : undefined}
          />
        </div>
        <div className={evidence.buttons}>
          <Button type="submit" label={auditLog.apply} />
          <Button
            label={auditLog.clear}
            kind="secondary"
            onClick={() => {
              setDraft(EMPTY);
              apply(EMPTY);
            }}
          />
        </div>
      </form>
    </Card>
  );
}
