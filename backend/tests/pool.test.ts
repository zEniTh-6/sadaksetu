import {
  closePool,
  openPool,
  query,
  withConnection,
  withTransaction,
} from "../src/db/pool";
import { loadTestDbConfig } from "./testDatabase";

beforeAll(async () => {
  await openPool(loadTestDbConfig());
  await withConnection((connection) =>
    connection.execute("CREATE TABLE pool_test (id NUMBER PRIMARY KEY)"),
  );
});

afterAll(async () => {
  await withConnection((connection) =>
    connection.execute("DROP TABLE pool_test PURGE"),
  );
  await closePool();
});

test("sessions use UTC", async () => {
  const rows = await query("SELECT SESSIONTIMEZONE AS zone FROM dual");

  expect(rows).toEqual([{ ZONE: "UTC" }]);
});

test("commits a transaction that succeeds", async () => {
  await withTransaction((connection) =>
    connection.execute("INSERT INTO pool_test (id) VALUES (1)"),
  );

  const rows = await query("SELECT id FROM pool_test WHERE id = :id", {
    id: 1,
  });
  expect(rows).toEqual([{ ID: 1 }]);
});

test("rolls back a transaction that fails", async () => {
  const failing = withTransaction(async (connection) => {
    await connection.execute("INSERT INTO pool_test (id) VALUES (2)");
    throw new Error("stop");
  });

  await expect(failing).rejects.toThrow("stop");
  expect(await query("SELECT id FROM pool_test WHERE id = 2")).toEqual([]);
});
