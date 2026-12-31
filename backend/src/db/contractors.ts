import oracledb, { type Connection } from "oracledb";
import { query, queryOn } from "./pool";

export interface Contractor {
  id: number;
  companyName: string;
  contactPhone: string | null;
  isActive: boolean;
  openJobs: number;
  account: { id: number; fullName: string; phone: string };
}

interface ContractorRow {
  ID: number;
  COMPANY_NAME: string;
  CONTACT_PHONE: string | null;
  IS_ACTIVE: number;
  OPEN_JOBS: number;
  USER_ID: number;
  FULL_NAME: string;
  PHONE: string;
}

const SELECT_CONTRACTOR = `
  SELECT c.id, c.company_name, c.contact_phone, c.is_active,
         (SELECT COUNT(*) FROM assignments a
          WHERE a.contractor_id = c.id AND a.ended_at IS NULL) AS open_jobs,
         u.id AS user_id, u.full_name, u.phone
  FROM contractors c JOIN users u ON u.contractor_id = c.id`;

function toContractor(row: ContractorRow): Contractor {
  return {
    id: row.ID,
    companyName: row.COMPANY_NAME,
    contactPhone: row.CONTACT_PHONE,
    isActive: row.IS_ACTIVE === 1,
    openJobs: row.OPEN_JOBS,
    account: { id: row.USER_ID, fullName: row.FULL_NAME, phone: row.PHONE },
  };
}

export async function findContractors(): Promise<Contractor[]> {
  const rows = await query<ContractorRow>(
    `${SELECT_CONTRACTOR} ORDER BY c.company_name, c.id`,
  );
  return rows.map(toContractor);
}

// Locks the company, so that it cannot get a job and be deactivated at once.
export async function lockContractor(
  connection: Connection,
  id: number,
): Promise<Contractor | undefined> {
  await queryOn(
    connection,
    "SELECT id FROM contractors WHERE id = :id FOR UPDATE",
    { id },
  );
  const [row] = await queryOn<ContractorRow>(
    connection,
    `${SELECT_CONTRACTOR} WHERE c.id = :id`,
    { id },
  );
  return row && toContractor(row);
}

export async function insertContractor(
  connection: Connection,
  companyName: string,
  contactPhone?: string,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO contractors (company_name, contact_phone, is_active, created_at)
     VALUES (:company_name, :contact_phone, 1, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      company_name: companyName,
      contact_phone: contactPhone ?? null,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function updateContractor(
  connection: Connection,
  contractor: Contractor,
): Promise<void> {
  await connection.execute(
    `UPDATE contractors
     SET company_name = :company_name, contact_phone = :contact_phone,
         is_active = :is_active
     WHERE id = :id`,
    {
      id: contractor.id,
      company_name: contractor.companyName,
      contact_phone: contractor.contactPhone,
      is_active: contractor.isActive ? 1 : 0,
    },
  );
}
