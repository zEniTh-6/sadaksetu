import oracledb, { type Connection } from "oracledb";

export async function insertContractor(
  connection: Connection,
  companyName: string,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO contractors (company_name, is_active, created_at)
     VALUES (:company_name, 1, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      company_name: companyName,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}
