import { createServer, type AddressInfo, type Socket } from "node:net";
import request from "supertest";
import { createApp } from "../src/app";
import { closePool, openPool } from "../src/db/pool";
import { loadTestConfig } from "./testDatabase";

const app = createApp(loadTestConfig());

afterEach(async () => {
  await closePool();
  jest.restoreAllMocks();
});

test("GET /health is ok when the database answers", async () => {
  await openPool(loadTestConfig().db);

  const response = await request(app).get("/health");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ ok: true, database: "up" });
});

test("GET /health returns 503 when the database is down", async () => {
  jest.spyOn(console, "error").mockImplementation();
  await openPool({ ...loadTestConfig().db, connectString: "127.0.0.1:1/NONE" });

  const response = await request(app).get("/health");

  expect(response.status).toBe(503);
  expect(response.body).toEqual({ ok: false, database: "down" });
}, 15000);

test("GET /health returns 503 when the database does not reply", async () => {
  jest.spyOn(console, "error").mockImplementation();
  const sockets: Socket[] = [];
  const silent = createServer((socket) => sockets.push(socket));
  await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
  const { port } = silent.address() as AddressInfo;
  await openPool({
    ...loadTestConfig().db,
    connectString: `127.0.0.1:${port}/NONE`,
  });

  const response = await request(app).get("/health");

  sockets.forEach((socket) => socket.destroy());
  silent.close();
  expect(response.status).toBe(503);
}, 15000);
