import type { Express } from "express";
import request from "supertest";
import { createAccount, type AccountDetails } from "../src/auth/accounts";
import { query, withTransaction } from "../src/db/pool";

export const PASSWORD = "pothole 2027";

export const citizen: AccountDetails = {
  role: "CITIZEN",
  fullName: "Asha Patil",
  phone: "9876543210",
  password: PASSWORD,
};

export const officer: AccountDetails = {
  role: "OFFICER",
  fullName: "Ravi Kulkarni",
  phone: "9876543211",
  password: PASSWORD,
};

export const admin: AccountDetails = {
  role: "ADMIN",
  fullName: "Meera Joshi",
  phone: "9876543212",
  password: PASSWORD,
};

export async function login(app: Express, phone: string) {
  const response = await request(app)
    .post("/auth/login")
    .send({ phone, password: PASSWORD });
  expect(response.status).toBe(200);
  return response.body as { accessToken: string; refreshToken: string };
}

export async function createAndLogin(app: Express, details: AccountDetails) {
  const user = await createAccount(details, "SYSTEM");
  return { user, ...(await login(app, details.phone)) };
}

export async function disable(userId: number) {
  await withTransaction((connection) =>
    connection.execute("UPDATE users SET is_active = 0 WHERE id = :id", {
      id: userId,
    }),
  );
}

export function auditRows(action: string) {
  return query(
    `SELECT actor_id, actor_role, entity_id, old_value, new_value
     FROM audit_log WHERE action = :action ORDER BY id`,
    { action },
  );
}
