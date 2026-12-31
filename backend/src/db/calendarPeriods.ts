import oracledb, { type Connection } from "oracledb";
import type { CalendarPeriod } from "../domain/workingDays";
import { queryOn } from "./pool";

export type PeriodDetails = Omit<CalendarPeriod, "id">;

interface PeriodRow {
  ID: number;
  NAME: string;
  PERIOD_TYPE: CalendarPeriod["type"];
  FIRST_DAY: string;
  LAST_DAY: string;
  APPLIES_TO_HIGH: number;
}

const SELECT_PERIODS = `
  SELECT id, name, period_type, TO_CHAR(first_day, 'YYYY-MM-DD') AS first_day,
         TO_CHAR(last_day, 'YYYY-MM-DD') AS last_day, applies_to_high
  FROM calendar_periods p`;

function toPeriod(row: PeriodRow): CalendarPeriod {
  return {
    id: row.ID,
    name: row.NAME,
    type: row.PERIOD_TYPE,
    firstDay: row.FIRST_DAY,
    lastDay: row.LAST_DAY,
    appliesToHigh: row.APPLIES_TO_HIGH === 1,
  };
}

function toBinds(period: PeriodDetails) {
  return {
    name: period.name,
    period_type: period.type,
    first_day: period.firstDay,
    last_day: period.lastDay,
    applies_to_high: period.appliesToHigh ? 1 : 0,
  };
}

export async function findCalendarPeriods(
  connection: Connection,
): Promise<CalendarPeriod[]> {
  const rows = await queryOn<PeriodRow>(
    connection,
    `${SELECT_PERIODS} ORDER BY p.first_day, p.id`,
    {},
  );
  return rows.map(toPeriod);
}

export async function lockCalendarPeriod(
  connection: Connection,
  id: number,
): Promise<CalendarPeriod | undefined> {
  const [row] = await queryOn<PeriodRow>(
    connection,
    `${SELECT_PERIODS} WHERE id = :id FOR UPDATE`,
    { id },
  );
  return row && toPeriod(row);
}

export async function insertCalendarPeriod(
  connection: Connection,
  period: PeriodDetails,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO calendar_periods (name, period_type, first_day, last_day,
                                   applies_to_high, created_at)
     VALUES (:name, :period_type, TO_DATE(:first_day, 'YYYY-MM-DD'),
             TO_DATE(:last_day, 'YYYY-MM-DD'), :applies_to_high,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      ...toBinds(period),
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function updateCalendarPeriod(
  connection: Connection,
  id: number,
  period: PeriodDetails,
): Promise<void> {
  await connection.execute(
    `UPDATE calendar_periods
     SET name = :name, period_type = :period_type,
         first_day = TO_DATE(:first_day, 'YYYY-MM-DD'),
         last_day = TO_DATE(:last_day, 'YYYY-MM-DD'),
         applies_to_high = :applies_to_high
     WHERE id = :id`,
    { ...toBinds(period), id },
  );
}

export async function deleteCalendarPeriod(
  connection: Connection,
  id: number,
): Promise<void> {
  await connection.execute("DELETE FROM calendar_periods WHERE id = :id", {
    id,
  });
}
