import { Router } from "express";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import {
  AUDIT_ACTIONS,
  countAuditRecords,
  findAuditRecords,
  insertAuditEntry,
  type AuditFilter,
  type AuditRecord,
} from "../db/auditLog";
import { withConnection, withTransaction } from "../db/pool";
import { ROLES } from "../db/users";
import { nextDay, timeInCity } from "../domain/workingDays";
import { HttpError } from "../errors";
import { issueReference } from "../issues/views";
import { idField, pageQuery, parseInput } from "../validation";

const MAX_EXPORT_ROWS = 10_000;

const filterFields = z.strictObject({
  // Days in India, both included.
  from: z.iso.date("Use a date such as 2027-01-26").optional(),
  to: z.iso.date("Use a date such as 2027-01-26").optional(),
  person: idField.optional(),
  citizen: idField.optional(),
  role: z.enum([...ROLES, "SYSTEM"]).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  issue: idField.optional(),
});
type FilterFields = z.infer<typeof filterFields>;

const listQuery = filterFields.extend(pageQuery.shape);

// Read-only, apart from the entry that an export adds about itself.
export function auditLogRoutes(): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    const { page, pageSize, ...fields } = parseInput(listQuery, req.query);
    const filter = toFilter(fields);
    const view = await withConnection(async (connection) => ({
      entries: (
        await findAuditRecords(
          connection,
          filter,
          (page - 1) * pageSize,
          pageSize,
        )
      ).map(auditView),
      total: await countAuditRecords(connection, filter),
    }));
    res.json({ ...view, page, pageSize });
  });
  router.post("/export", async (req, res) => {
    const fields = parseInput(filterFields, req.body ?? {});
    const filter = toFilter(fields);
    const records = await withTransaction(async (connection) => {
      const total = await countAuditRecords(connection, filter);
      if (total > MAX_EXPORT_ROWS) {
        throw new HttpError(
          409,
          `This export has ${total} entries, and the limit is ${MAX_EXPORT_ROWS}. Choose a shorter period.`,
        );
      }
      const found = await findAuditRecords(connection, filter, 0, total);
      await insertAuditEntry(connection, {
        actor: currentUser(req),
        action: "AUDIT_EXPORTED",
        entityType: "AUDIT_LOG",
        newValue: `${total} entries`,
        evidenceRefs: Object.entries(fields)
          .map(([name, value]) => `${name}:${value}`)
          .join(","),
      });
      return found;
    });
    res
      .set("Cache-Control", "no-store")
      .attachment("audit-log.csv")
      .type("text/csv")
      .send(toCsv(records));
  });
  return router;
}

function toFilter({ from, to, person, citizen, ...rest }: FilterFields) {
  if (from && to && from > to) {
    throw new HttpError(400, "to: Must not be before the first day");
  }
  const filter: AuditFilter = {
    from: from ? timeInCity(from, 0) : undefined,
    until: to ? timeInCity(nextDay(to), 0) : undefined,
    personId: person,
    citizenId: citizen,
    role: rest.role,
    action: rest.action,
    issueId: rest.issue,
  };
  return filter;
}

export function auditView(record: AuditRecord) {
  return {
    ...record,
    reference: record.issueId === null ? null : issueReference(record.issueId),
  };
}

const CSV_HEADINGS = [
  "Entry",
  "Time (India)",
  "Role",
  "Person",
  "Person number",
  "Action",
  "Report",
  "About",
  "Old value",
  "New value",
  "Reason",
  "References",
];

const indianTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  dateStyle: "short",
  timeStyle: "medium",
});

// With a byte order mark, so that Excel reads Marathi text correctly.
export function toCsv(records: AuditRecord[]): string {
  const rows = records.map((record) => [
    record.id,
    indianTime.format(record.at),
    record.actor.role,
    record.actor.name,
    record.actor.id,
    record.action,
    record.issueId && issueReference(record.issueId),
    subjectText(record.subject),
    record.oldValue,
    record.newValue,
    record.reason,
    // The address of a computer is only on the page.
    record.evidenceRefs?.startsWith("ip:") ? null : record.evidenceRefs,
  ]);
  const lines = [CSV_HEADINGS, ...rows].map((row) =>
    row.map(csvCell).join(","),
  );
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function subjectText({ type, id, role, name }: AuditRecord["subject"]) {
  return [role ?? type, id, name].filter(Boolean).join(" ");
}

// A spreadsheet would run text that starts like a formula.
function csvCell(value: string | number | null): string {
  const text = String(value ?? "");
  const safe = /^\s*[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}
