import express from "express";
import request from "supertest";
import { createApp } from "../src/app";
import { errorHandler, HttpError } from "../src/errors";
import { loadTestConfig } from "./testDatabase";

function appThatThrows(error: Error, isProduction: boolean) {
  const app = express();
  app.get("/", () => {
    throw error;
  });
  app.use(errorHandler(isProduction));
  return app;
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation();
});

afterEach(() => {
  jest.restoreAllMocks();
});

test("hides unexpected errors in production", async () => {
  const app = appThatThrows(new Error("ORA-00942: secret table"), true);

  const response = await request(app).get("/");

  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { message: "Internal server error" },
  });
  expect(console.error).toHaveBeenCalled();
});

test("logs the place of an error without its message or the query", async () => {
  const error = new Error("row with PHONE 9876543210 already exists");

  await request(appThatThrows(error, true)).get("/?lat=16.8524");

  const logged = jest.mocked(console.error).mock.calls.flat().join();
  expect(logged).toMatch(/^GET \/: Error/);
  expect(logged).not.toMatch(/9876543210|16\.8524/);
});

test("shows the stack trace in development", async () => {
  const response = await request(appThatThrows(new Error("boom"), false)).get(
    "/",
  );

  expect(response.status).toBe(500);
  expect(response.body.error.message).toBe("boom");
  expect(response.body.error.stack).toContain("errors.test.ts");
});

test("returns the status and message of an HttpError", async () => {
  const app = appThatThrows(new HttpError(403, "Not your report"), true);

  const response = await request(app).get("/");

  expect(response.status).toBe(403);
  expect(response.body).toEqual({ error: { message: "Not your report" } });
});

test("returns the code of an HttpError that has one", async () => {
  const error = new HttpError(400, "Too far away", "OUTSIDE_CITY");

  const response = await request(appThatThrows(error, true)).get("/");

  expect(response.body).toEqual({
    error: { message: "Too far away", code: "OUTSIDE_CITY" },
  });
});

test("returns JSON for an unknown path", async () => {
  const response = await request(createApp(loadTestConfig())).get(
    "/nothing-here",
  );

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: { message: "Not found" } });
});

test("returns 400 for invalid JSON", async () => {
  const response = await request(createApp(loadTestConfig()))
    .post("/health")
    .set("Content-Type", "application/json")
    .send("{not json");

  expect(response.status).toBe(400);
  expect(response.body.error).not.toHaveProperty("stack");
});
