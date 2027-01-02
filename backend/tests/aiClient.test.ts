import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { AiRefused, AiUnavailable, createAiClient } from "../src/ai/AiClient";

const KEY = "k".repeat(32);
const PHOTO = Buffer.from("a small copy");
const model = { name: "a-model", version: "1" };
const VALID = {
  verdict: "VALID",
  reason: "POTHOLE",
  confidence: 0.8,
  model,
};

let server: Server;
let answer: (response: ServerResponse) => void;
let received: { url?: string; key?: unknown; body: string };

beforeAll(async () => {
  server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      received = { url: request.url, key: request.headers["x-ai-key"], body };
      answer(response);
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

function client(timeoutMs = 2000) {
  const { port } = server.address() as AddressInfo;
  return createAiClient({
    url: `http://127.0.0.1:${port}`,
    key: KEY,
    timeoutMs,
  });
}

const reply =
  (status: number, body: unknown, headers = {}) =>
  (response: ServerResponse) =>
    response.writeHead(status, headers).end(JSON.stringify(body));

test("sends the photo with the key and reads the answer", async () => {
  answer = reply(200, VALID);

  expect(await client().validatePhoto(PHOTO)).toEqual(VALID);
  expect(received).toEqual({
    url: "/validate-photo",
    key: KEY,
    body: "a small copy",
  });
});

test("compares one text with others", async () => {
  answer = reply(200, { similarities: [0.9, 0.2], model });

  const result = await client().compareTexts("one", ["two", "three"]);

  expect(result.similarities).toEqual([0.9, 0.2]);
  expect(JSON.parse(received.body)).toEqual({
    text: "one",
    others: ["two", "three"],
  });
  await expect(client().compareTexts("one", ["two"])).rejects.toMatchObject({
    code: "AI_WRONG_ANSWER",
  });
});

test.each([
  ["busy", reply(503, {}), "AI_STATUS_503"],
  ["a wrong key", reply(403, {}), "AI_STATUS_403"],
  ["an unknown verdict", reply(200, { ...VALID, verdict: "REPAIRED" }), /./],
  [
    "a redirect",
    reply(307, {}, { location: "http://example.com/" }),
    "AI_NOT_REACHED",
  ],
  [
    "no JSON",
    (response: ServerResponse) => response.end("<html>"),
    "AI_WRONG_ANSWER",
  ],
  [
    "a broken connection",
    (response: ServerResponse) => response.destroy(),
    "AI_NOT_REACHED",
  ],
])("%s means that the service cannot be used", async (_case, send, code) => {
  answer = send as typeof answer;

  const failure = client().validatePhoto(PHOTO);

  await expect(failure).rejects.toBeInstanceOf(AiUnavailable);
  await expect(failure).rejects.toMatchObject({
    code: typeof code === "string" ? code : expect.stringMatching(code),
  });
});

test("gives up after the timeout", async () => {
  answer = () => undefined;

  await expect(client(50).validatePhoto(PHOTO)).rejects.toMatchObject({
    code: "AI_TIMEOUT",
  });
});

test("a photo that the service cannot read is not an outage", async () => {
  answer = reply(422, {});

  await expect(client().validatePhoto(PHOTO)).rejects.toBeInstanceOf(AiRefused);
});
