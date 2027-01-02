import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import sharp from "sharp";
import request from "supertest";
import { AiRefused, AiUnavailable, type AiClient } from "../src/ai/AiClient";
import { createApp } from "../src/app";
import { closePool, query, timeBind, withTransaction } from "../src/db/pool";
import type { User } from "../src/db/users";
import { aiChecks } from "../src/jobs/aiChecks";
import { deleteRecordings } from "../src/jobs/deleteRecordings";
import { runNextJob } from "../src/jobs/runJobs";
import { scheduleEvery } from "../src/jobs/schedule";
import { writeOutRecordings } from "../src/jobs/writeOutRecordings";
import {
  admin,
  auditRows,
  citizen,
  createAndLogin,
  officer,
  PASSWORD,
} from "./accounts";
import { createRecording } from "./recordingFiles";
import {
  deleteTestData,
  loadTestConfig,
  openTestDatabase,
} from "./testDatabase";

jest.setTimeout(30_000);

const config = loadTestConfig();
const KEY = "k".repeat(32);
const MODEL = { name: "a-model", version: "1" };
const TEXT = "बस थांब्याजवळ मोठा खड्डा आहे";
const WAV = createRecording({});

interface Account {
  user: User;
  accessToken: string;
}

let app: Express;
let asha: Account;
let patil: Account;
let boss: Account;
let krishna: Account;
let photo: Buffer;
// What the speech service does with a request.
let answer: (path: string) => {
  status?: number;
  body?: unknown;
  wait?: number;
};
let service: Server;
let asked: string[];

const withVoice = (isOn = true) =>
  createApp({
    ...config,
    ai: {
      url: `http://127.0.0.1:${(service.address() as AddressInfo).port}`,
      key: KEY,
      timeoutMs: 5000,
    },
    reports: {
      ...config.reports,
      voice: { ...config.reports.voice, isOn, waitMs: 300 },
    },
  });

beforeAll(async () => {
  await openTestDatabase();
  photo = await sharp({
    create: { width: 80, height: 60, channels: 3, background: "grey" },
  })
    .jpeg()
    .toBuffer();
  service = createServer((req, res) => {
    asked.push(req.url!);
    const { status = 200, body = {}, wait = 0 } = answer(req.url!);
    req.resume();
    setTimeout(() => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    }, wait);
  });
  await new Promise<void>((done) => service.listen(0, "127.0.0.1", done));
});
afterAll(async () => {
  service.closeAllConnections();
  service.close();
  await closePool();
});
beforeEach(async () => {
  await deleteTestData();
  asked = [];
  answer = () => ({ body: { text: TEXT, model: MODEL } });
  app = withVoice();
  asha = await createAndLogin(app, citizen);
  patil = await createAndLogin(app, officer);
  boss = await createAndLogin(app, admin);
  krishna = await createAndLogin(app, {
    role: "CONTRACTOR",
    fullName: "Nitin Jadhav",
    phone: "9876543230",
    password: PASSWORD,
    companyName: "Krishna Roadworks",
  });
});

const get = (path: string, { accessToken }: Account) =>
  request(app).get(path).auth(accessToken, { type: "bearer" });
const post = (path: string, { accessToken }: Account) =>
  request(app).post(path).auth(accessToken, { type: "bearer" });

function change(sql: string, binds: Record<string, string | number | Date>) {
  const typed = Object.entries(binds).map(([name, value]) => [
    name,
    value instanceof Date ? timeBind(value) : value,
  ]);
  return withTransaction((connection) =>
    connection.execute(sql, Object.fromEntries(typed)),
  );
}
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);

function send(
  fields: Record<string, string> = {},
  recording: Buffer | null = WAV,
  requestId = randomUUID(),
) {
  const call = post("/issues", asha)
    .field({
      lat: "16.8524",
      lng: "74.5815",
      client_request_id: requestId,
      ...(recording && { voice_language: "mr" }),
      ...fields,
    })
    .attach("photo", photo, "p.jpg");
  return recording ? call.attach("recording", recording, "v.wav") : call;
}
async function addReport(
  fields?: Record<string, string>,
  recording?: Buffer | null,
): Promise<number> {
  const response = await send(fields, recording);
  expect(response.status).toBe(201);
  return response.body.issue.id;
}

const askText = (language = "mr", recording: Buffer = WAV, who = asha) =>
  post("/issues/speech-to-text", who)
    .field({ language })
    .attach("recording", recording, "v.wav");

const review = async (id: number) =>
  (await get(`/officer/issues/${id}`, patil).expect(200)).body.issue;
const isStored = async (id: number) =>
  (
    await query(
      "SELECT id FROM issue_recordings WHERE issue_id = :id AND content IS NOT NULL",
      { id },
    )
  ).length === 1;

const client = (
  writeOut: AiClient["writeOut"] = async () => ({ text: TEXT, model: MODEL }),
): AiClient => ({ writeOut }) as Partial<AiClient> as AiClient;
const writeOut = (ai = client()) => runNextJob(writeOutRecordings(ai));

describe("before sending", () => {
  test("the citizen gets a text, and nothing is stored", async () => {
    const response = await askText();
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ text: TEXT });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(asked).toEqual(["/speech-to-text/mr"]);
    expect(await query("SELECT id FROM issue_recordings")).toEqual([]);
    expect(await query("SELECT id FROM issues")).toEqual([]);
  });

  test("a speech that was not understood has no text", async () => {
    answer = () => ({ body: { text: null, model: MODEL } });
    expect((await askText()).body).toEqual({ text: null });
    answer = () => ({ status: 422 });
    expect((await askText()).body).toEqual({ text: null });
  });

  test("a slow, busy or missing service says so, and the report still works", async () => {
    for (const problem of [{ wait: 2000 }, { status: 503 }, { body: {} }]) {
      answer = () => problem;
      const response = await askText();
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("SPEECH_UNAVAILABLE");
    }
    await addReport();
  });

  test("checks the file, the language, the role and the number of tries", async () => {
    expect((await askText("mr", photo)).status).toBe(400);
    expect((await askText("OTHER")).status).toBe(400);
    expect((await askText("mr", WAV, patil)).status).toBe(403);
    expect((await askText("mr", WAV, krishna)).status).toBe(403);
    for (let count = 2; count < 5; count++) {
      await askText().expect(200);
    }
    expect((await askText()).status).toBe(429);
    await addReport();
  });

  test("the switch turns only voice off", async () => {
    expect((await get("/city", asha)).body.voice).toEqual({
      maxSeconds: 60,
      waitSeconds: 0.3,
    });
    app = withVoice(false);
    expect((await get("/city", asha)).body.voice).toBeNull();
    expect((await askText()).status).toBe(503);
    expect(asked).toEqual([]);
    await addReport({ description: "Deep pothole" }, null);
    // It waited on the phone since voice was on.
    const id = await addReport();
    expect(await isStored(id)).toBe(true);
    expect((await get(`/issues/${id}/recording`, patil)).status).toBe(200);
  });
});

describe("a report with a recording", () => {
  test("keeps what the citizen corrected, and staff can play the recording", async () => {
    const id = await addReport({ description: "Deep pothole at the bus stop" });

    expect(await writeOut()).toBe(false);
    for (const who of [patil, boss]) {
      const played = await get(`/issues/${id}/recording`, who).buffer(true);
      expect(played.status).toBe(200);
      expect(played.headers["content-type"]).toBe("audio/wav");
      expect(played.headers["cache-control"]).toBe("no-store");
      expect(Number(played.headers["content-length"])).toBe(WAV.length);
    }
    const issue = await review(id);
    expect(issue.description).toBe("Deep pothole at the bus stop");
    expect(issue.recording).toMatchObject({
      language: "mr",
      textState: "CITIZEN",
      isKept: true,
    });
  });

  test("only staff can play it, and every time is checked", async () => {
    const id = await addReport();
    for (const who of [asha, krishna]) {
      expect((await get(`/issues/${id}/recording`, who)).status).toBe(403);
    }
    expect((await request(app).get(`/issues/${id}/recording`)).status).toBe(
      401,
    );
    await get(`/issues/${id}/recording`, patil).expect(200);
    await change("UPDATE users SET is_active = 0 WHERE id = :id", {
      id: patil.user.id,
    });
    expect((await get(`/issues/${id}/recording`, patil)).status).not.toBe(200);
  });

  test("sent twice is stored once", async () => {
    const requestId = randomUUID();
    await send({}, WAV, requestId).expect(201);
    await send({}, WAV, requestId).expect(200);
    expect(await query("SELECT id FROM issue_recordings")).toHaveLength(1);
  });

  test("needs a text or a recording, and a good file with a language", async () => {
    expect((await send({}, null)).status).toBe(400);
    const wrong = await send({}, photo);
    expect(wrong.body.error.code).toBe("RECORDING_INVALID");
    expect((await send({ voice_language: "" })).status).toBe(400);
    expect((await send({ voice_language: "fr" })).status).toBe(400);
    const long = await send({}, Buffer.alloc(7_000_000));
    expect(long.status).toBe(413);
    expect(await query("SELECT id FROM issues")).toEqual([]);
  });
});

describe("a text that is written out later", () => {
  test("is marked as unchecked and changes nothing else", async () => {
    const id = await addReport();
    const before = await review(id);
    expect(before.description).toBe("Voice message, not written out yet");

    expect(await writeOut()).toBe(true);

    const after = await review(id);
    expect(after.description).toBe(TEXT);
    expect(after.recording).toMatchObject({
      textState: "UNCHECKED",
      originalText: TEXT,
      checkedBy: null,
    });
    for (const name of ["status", "closure", "flags", "timeline"]) {
      expect(after[name]).toEqual(before[name]);
    }
    const [row] = await query<{ PRIORITY: string | null }>(
      "SELECT priority FROM issues WHERE id = :id",
      { id },
    );
    expect(row.PRIORITY).toBeNull();
    const own = (await get(`/issues/${id}`, asha)).body.issue;
    expect(own.voice.textState).toBe("UNCHECKED");
  });

  test("waits while the service is down", async () => {
    const id = await addReport();
    const down = client(async () => {
      throw new AiUnavailable("AI_NOT_REACHED");
    });
    expect(await writeOut(down)).toBe(true);
    expect((await review(id)).recording.textState).toBe("WAITING");
    await change(
      "UPDATE jobs SET run_at = SYSTIMESTAMP WHERE job_type = :type",
      { type: "WRITE_OUT" },
    );
    await writeOut();
    expect((await review(id)).description).toBe(TEXT);
  });

  test("never replaces what an Officer typed in the meantime", async () => {
    const id = await addReport();
    const slow = client(async () => {
      await post(`/officer/issues/${id}/description`, patil)
        .send({ description: "Pothole at the bus stop" })
        .expect(200);
      return { text: TEXT, model: MODEL };
    });
    await writeOut(slow);
    const issue = await review(id);
    expect(issue.description).toBe("Pothole at the bus stop");
    expect(issue.recording.textState).toBe("OFFICER");
  });

  test.each([
    ["another language", { voice_language: "OTHER" }, client()],
    ["no words", {}, client(async () => ({ text: null, model: MODEL }))],
    [
      "a file that the service cannot read",
      {},
      client(async () => {
        throw new AiRefused("AI_STATUS_422");
      }),
    ],
  ])(
    "%s: not transcribed, and the Officer listens",
    async (_name, fields, ai) => {
      const id = await addReport(fields);
      await writeOut(ai);
      const issue = await review(id);
      expect(issue.description).toBe("Voice message, not transcribed");
      expect(issue.recording.textState).toBe("NOT_TRANSCRIBED");
      await get(`/issues/${id}/recording`, patil).expect(200);
    },
  );

  test("is not in any log or in the audit log", async () => {
    const lines: string[] = [];
    for (const name of ["log", "error"] as const) {
      jest
        .spyOn(console, name)
        .mockImplementation((...parts) => void lines.push(parts.join(" ")));
    }
    try {
      const id = await addReport();
      await askText();
      answer = () => ({ status: 500, body: { text: TEXT } });
      await askText();
      await writeOut();
      await post(`/officer/issues/${id}/description`, patil).send({
        description: "Secret words",
      });
    } finally {
      jest.restoreAllMocks();
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toMatch(/खड्डा|RIFF|Secret/);
    const [{ FOUND }] = await query<{ FOUND: number }>(
      `SELECT COUNT(*) AS found FROM audit_log
       WHERE reason LIKE '%Secret%' OR new_value LIKE '%Secret%'
          OR old_value LIKE :text OR reason LIKE :text`,
      { text: "%खड्डा%" },
    );
    expect(FOUND).toBe(0);
  });
});

describe("the check of an Officer", () => {
  const check = (id: number, description: string, who = patil) =>
    post(`/officer/issues/${id}/description`, who).send({ description });

  test("keeps the original text, and then the contractor sees the description", async () => {
    const id = await addReport();
    await writeOut();
    await post(`/officer/issues/${id}/accept`, patil).expect(200);
    await post(`/officer/issues/${id}/priority`, patil)
      .send({ priority: "HIGH", suggestedPriority: "LOW", reason: "School" })
      .expect(200);
    await post(`/officer/issues/${id}/assign`, patil)
      .send({
        contractorId: krishna.user.contractorId,
        deadline: ago(-10).toISOString().slice(0, 10),
      })
      .expect(201);
    const job = () => get(`/contractor/jobs/${id}`, krishna);
    expect((await job()).body.job.description).toBe(
      "SMKC has not checked the description yet.",
    );
    expect((await job()).text).not.toContain(TEXT);

    const response = await check(id, "Large pothole at the bus stop");

    expect(response.status).toBe(200);
    expect(response.body.issue.description).toBe(
      "Large pothole at the bus stop",
    );
    expect(response.body.issue.recording).toMatchObject({
      textState: "OFFICER",
      originalText: TEXT,
      checkedBy: patil.user.fullName,
    });
    expect((await job()).body.job.description).toBe(
      "Large pothole at the bus stop",
    );
    expect(await auditRows("DESCRIPTION_CHECKED")).toMatchObject([
      { ACTOR_ROLE: "OFFICER", OLD_VALUE: "UNCHECKED", NEW_VALUE: "CHANGED" },
    ]);
  });

  test("does not change what the citizen wrote", async () => {
    const typed = await addReport({ description: "Deep pothole" }, null);
    const checked = await addReport({ description: "Deep pothole" });
    for (const id of [typed, checked]) {
      expect((await check(id, "Something else")).status).toBe(409);
      expect((await review(id)).description).toBe("Deep pothole");
    }
  });

  test("needs an Officer, a text and an open report", async () => {
    const id = await addReport();
    expect((await check(id, " ")).status).toBe(400);
    for (const who of [asha, krishna]) {
      expect((await check(id, "x", who)).status).toBe(403);
    }
    await post(`/issues/${id}/withdraw`, asha)
      .send({ reason: "SENT_BY_MISTAKE" })
      .expect(200);
    expect((await check(id, "x")).status).toBe(409);
  });
});

describe("possible duplicates", () => {
  const LONG = "Deep pothole next to the bus stop near the market";
  const compared: string[][] = [];
  const texts = {
    compareTexts: async (text: string, others: string[]) => {
      compared.push([text, ...others]);
      return { similarities: others.map(() => 0.1), model: MODEL };
    },
  } as Partial<AiClient> as AiClient;
  const { COMPARE_TEXTS } = aiChecks(texts, config.reports);
  const compare = async () => {
    while (await runNextJob({ COMPARE_TEXTS })) {
      // Until none is left.
    }
  };
  const suggestedFor = async (id: number) =>
    (await review(id)).possibleDuplicates.map(
      (issue: { id: number }) => issue.id,
    );

  test("an unchecked or missing text is never a reason against one", async () => {
    compared.length = 0;
    const typed = await addReport({ description: LONG }, null);
    const missing = await addReport();
    const unchecked = await addReport();
    await writeOut();
    await writeOut(client(async () => ({ text: null, model: MODEL })));
    await compare();

    expect(compared).toEqual([]);
    expect((await suggestedFor(typed)).sort()).toEqual(
      [missing, unchecked].sort(),
    );
    expect(await suggestedFor(missing)).toContain(typed);
    expect(await suggestedFor(unchecked)).toContain(typed);

    // After the check the texts count, and these two are different.
    await post(`/officer/issues/${missing}/description`, patil)
      .send({ description: "Street light is broken in front of the school" })
      .expect(200);
    await compare();
    expect(compared).toHaveLength(1);
    expect(await suggestedFor(typed)).toEqual([unchecked]);
  });
});

describe("deleting recordings", () => {
  const run = async () => {
    await scheduleEvery(1, ["DELETE_RECORDINGS"], 1)(new Date());
    await change("DELETE FROM jobs WHERE job_type <> :type", {
      type: "DELETE_RECORDINGS",
    });
    await runNextJob(deleteRecordings(config.reports.detailWindowDays));
    await change("DELETE FROM jobs WHERE job_type = :type", {
      type: "DELETE_RECORDINGS",
    });
  };
  const resolve = (id: number, feedbackUntil: Date) =>
    change(
      `UPDATE issues SET status = 'RESOLVED', feedback_until = :until
       WHERE id = :id`,
      { id, until: feedbackUntil },
    );

  test("a resolved issue keeps it until the feedback is over", async () => {
    const id = await addReport();
    await writeOut();
    await run();
    await resolve(id, ago(-1));
    await run();
    expect(await isStored(id)).toBe(true);

    await resolve(id, ago(1));
    await run();

    expect(await isStored(id)).toBe(false);
    const issue = await review(id);
    expect(issue.description).toBe(TEXT);
    expect(issue.recording).toMatchObject({
      isKept: false,
      deletedAt: expect.any(String),
    });
    expect((await get(`/issues/${id}/recording`, patil)).status).toBe(404);
    expect(await auditRows("RECORDING_DELETED")).toMatchObject([
      { ACTOR_ROLE: "SYSTEM" },
    ]);
  });

  test("a rejected report keeps it while details are possible or open", async () => {
    const id = await addReport();
    await post(`/officer/issues/${id}/reject`, patil)
      .send({ reason: "NOT_A_POTHOLE", details: "Nothing to see" })
      .expect(200);
    await run();
    expect(await isStored(id)).toBe(true);
    await post(`/issues/${id}/details`, asha)
      .field({ details: "Look again", client_request_id: randomUUID() })
      .expect(201);
    await change("UPDATE issues SET closed_at = :at WHERE id = :id", {
      id,
      at: ago(20),
    });
    await run();
    expect(await isStored(id)).toBe(true);

    await change(
      `UPDATE added_details SET decision = 'KEPT', decision_reason = 'x',
              decided_by = :who, decided_at = SYSTIMESTAMP WHERE issue_id = :id`,
      { id, who: boss.user.id },
    );
    await run();
    expect(await isStored(id)).toBe(false);
  });

  test("a withdrawn report loses it at once", async () => {
    const id = await addReport();
    await post(`/issues/${id}/withdraw`, asha)
      .send({ reason: "SENT_BY_MISTAKE" })
      .expect(200);
    expect(await isStored(id)).toBe(false);
    expect(await writeOut()).toBe(true);
    expect((await review(id)).description).toBe(
      "Voice message, not transcribed",
    );
  });

  test("a linked duplicate follows its main issue", async () => {
    const main = await addReport({ description: "Deep pothole" }, null);
    const copy = await addReport();
    await post(`/officer/issues/${main}/accept`, patil).expect(200);
    await post(`/officer/issues/${copy}/link-duplicate`, patil)
      .send({ mainIssueId: main, reason: "The same one" })
      .expect(200);
    await change("UPDATE issues SET closed_at = :at WHERE id = :id", {
      id: copy,
      at: ago(90),
    });
    await run();
    expect(await isStored(copy)).toBe(true);
    await resolve(main, ago(1));
    await run();
    expect(await isStored(copy)).toBe(false);
  });

  test("an open dispute keeps it", async () => {
    const id = await addReport();
    await resolve(id, ago(1));
    await change(
      `INSERT INTO assignments (issue_id, contractor_id, assigned_by, officer_id,
         repair_round, default_deadline_on, created_at)
       VALUES (:id, :contractor, :officer, :officer, 1, SYSDATE, SYSTIMESTAMP)`,
      {
        id,
        contractor: krishna.user.contractorId!,
        officer: patil.user.id,
      },
    );
    await change(
      `INSERT INTO repair_submissions (issue_id, assignment_id, repair_round,
         work_date, state, is_location_missing, submitted_by, decided_by,
         decided_at, created_at)
       SELECT :id, MAX(id), 1, SYSDATE, 'APPROVED', 0, :who, :boss,
              SYSTIMESTAMP, SYSTIMESTAMP FROM assignments`,
      { id, who: krishna.user.id, boss: boss.user.id },
    );
    await change(
      `INSERT INTO disputes (issue_id, repair_round, submission_id, created_at)
       SELECT :id, 1, MAX(id), SYSTIMESTAMP FROM repair_submissions`,
      { id },
    );
    await run();
    expect(await isStored(id)).toBe(true);
    await change(
      `UPDATE disputes SET decision = 'DISMISSED', decision_reason = 'x',
              decided_by = :who, decided_at = SYSTIMESTAMP`,
      { who: boss.user.id },
    );
    await run();
    expect(await isStored(id)).toBe(false);
  });
});
