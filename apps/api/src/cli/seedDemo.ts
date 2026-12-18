import { generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import {
  canonicalJson,
  CSRF_HEADER,
  enrolResponseSchema,
  newInvitesSchema,
  sessionSchema,
  toBase64Url,
  uuidv7,
  type ReportPayloadV1,
} from "@plainsight/shared";
import { REPO_ROOT, loadConfig } from "../config.js";
import { hashPassword, passwordProblem } from "../services/passwords.js";

// Demo data for a first look at the app (prompt 08, step 1):
//   - the admin "demo-admin", with a password from DEMO_ADMIN_PASSWORD or a
//     random one printed once;
//   - a throwaway device, enrolled with a single-use invite like any phone;
//   - a handful of typed reports, signed by that device and filed through the
//     API, so each one has a receipt and an audit entry;
//   - three unused invites, printed as join links.
//
// The report sentences come from the organisers' synthetic starter pack
// (data/starter, CC BY 4.0, all fictional). The triage model trained on that
// file, so its suggestions on these rows show the flow and prove nothing
// about accuracy.
//
// The API must be running. Run it once:  npm run demo:seed

const USERNAME = "demo-admin";
const REPORT_COUNT = 7;
const INVITE_COUNT = 3;

const env = (name: string, fallback: string): string =>
  process.env[name] && process.env[name] !== "" ? process.env[name] : fallback;

interface DemoRow {
  pu_id: string;
  category: string;
  description: string;
}

/** One starter row per category, then one more from the first row's unit. */
async function demoRows(): Promise<DemoRow[]> {
  const csv = await readFile(
    join(REPO_ROOT, "data", "starter", "incident_reports_synthetic.csv"),
    "utf8",
  );
  if (csv.includes('"'))
    throw new Error("Unexpected quoted field in the incident reports CSV");
  const lines = csv.split(/\r?\n/).filter((line) => line.length > 0);
  const header = (lines.shift() ?? "").split(",");
  const at = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`The incident CSV lacks ${name}`);
    return index;
  };
  const [pu, category, description] = [
    at("pu_id"),
    at("category"),
    at("description"),
  ];
  const rows: DemoRow[] = lines.map((line) => {
    const cells = line.split(",");
    return {
      pu_id: cells[pu] ?? "",
      category: cells[category] ?? "",
      description: cells[description] ?? "",
    };
  });
  const picked: DemoRow[] = [];
  for (const row of rows) {
    if (picked.length >= REPORT_COUNT - 1) break;
    if (!picked.some((other) => other.category === row.category))
      picked.push(row);
  }
  // A second report from the first unit and category, so the queue shows a link.
  const first = picked[0];
  const echo = rows.find(
    (row) =>
      first !== undefined &&
      row.category === first.category &&
      row.description !== first.description,
  );
  if (first && echo) picked.push({ ...echo, pu_id: first.pu_id });
  return picked;
}

async function waitForApi(api: string): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const answer = await fetch(`${api}/v1/health`);
      if (answer.ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(
    `No answer from the API at ${api}. Start it, then run again.`,
  );
}

async function expectOk(answer: Response, what: string): Promise<unknown> {
  if (!answer.ok) {
    // The status only: an error body could repeat what was sent.
    throw new Error(`${what} failed with status ${answer.status}.`);
  }
  return answer.json();
}

/** "24 hours", "7 days", "36 hours". */
function lifetime(hours: number): string {
  if (hours % 24 === 0 && hours > 24) return `${hours / 24} days`;
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const api = env("DEMO_API_URL", `http://127.0.0.1:${config.port}`);
  const observerUrl = env("DEMO_OBSERVER_URL", "http://localhost:5173");
  const dashboardUrl = env("DEMO_DASHBOARD_URL", "http://localhost:5174");
  if (!config.corsOrigins.includes(dashboardUrl)) {
    throw new Error("DEMO_DASHBOARD_URL must be one of CORS_ORIGINS.");
  }

  const pool = new pg.Pool({ connectionString: config.ownerDatabaseUrl });
  let password = process.env.DEMO_ADMIN_PASSWORD ?? "";
  const generated = password === "";
  try {
    const existing = await pool.query<{ reports: string }>(
      `SELECT (SELECT count(*) FROM reports) AS reports
         FROM coordinators WHERE username = $1`,
      [USERNAME],
    );
    if (existing.rows[0] && Number(existing.rows[0].reports) > 0) {
      process.stdout.write(
        [
          "",
          "Demo data is already in place. Nothing changed.",
          `  Dashboard     ${dashboardUrl}  (sign in as ${USERNAME})`,
          `  Observer app  ${observerUrl}`,
          "Forgot the password? Set a new one:",
          `  npm run coordinator:create -- ${USERNAME}`,
          "",
        ].join("\n"),
      );
      return;
    }

    if (generated) password = randomBytes(12).toString("base64url");
    const problem = passwordProblem(password);
    if (problem) throw new Error(`DEMO_ADMIN_PASSWORD: ${problem}`);
    await pool.query(
      `INSERT INTO coordinators (username, password_hash, role) VALUES ($1, $2, 'admin')
       ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
      [USERNAME, await hashPassword(password)],
    );
  } finally {
    await pool.end();
  }

  await waitForApi(api);

  // Sign in as a browser on the dashboard would.
  const signIn = await fetch(`${api}/v1/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: dashboardUrl },
    body: JSON.stringify({ username: USERNAME, password }),
  });
  const session = sessionSchema.parse(await expectOk(signIn, "Sign-in"));
  const cookie = (signIn.headers.getSetCookie()[0] ?? "").split(";")[0] ?? "";
  const asAdmin = {
    "Content-Type": "application/json",
    Origin: dashboardUrl,
    Cookie: cookie,
    [CSRF_HEADER]: session.csrf_token,
  };
  const mint = async (count: number): Promise<string[]> => {
    const answer = await fetch(`${api}/v1/invites`, {
      method: "POST",
      headers: asAdmin,
      body: JSON.stringify({ count }),
    });
    const body = newInvitesSchema.parse(await expectOk(answer, "New invites"));
    return body.invites.map((invite) => invite.code);
  };

  // A throwaway device. Its private key lives in this process only.
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const spki = publicKey.export({ format: "der", type: "spki" });
  const [deviceInvite] = await mint(1);
  const enrolled = await fetch(`${api}/v1/devices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      invite_code: deviceInvite,
      public_key: toBase64Url(spki),
    }),
  });
  const { device } = enrolResponseSchema.parse(
    await expectOk(enrolled, "Enrolment"),
  );

  const rows = await demoRows();
  const now = Date.now();
  let filed = 0;
  for (const [index, row] of rows.entries()) {
    const payload: ReportPayloadV1 = {
      v: 1,
      report_id: uuidv7(),
      device_id: device.device_id,
      pu_id: row.pu_id,
      // Spread over the last half hour, oldest first.
      captured_at: new Date(now - (rows.length - index) * 4 * 60_000)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z"),
      input_mode: "text",
      language_hint: "en",
      text: row.description,
      audio_sha256: null,
      audio_mime: null,
    };
    const signature = toBase64Url(
      sign("sha256", Buffer.from(canonicalJson(payload), "utf8"), {
        key: privateKey,
        dsaEncoding: "ieee-p1363",
      }),
    );
    const form = new FormData();
    form.set("payload", JSON.stringify(payload));
    form.set("signature", signature);
    await expectOk(
      await fetch(`${api}/v1/reports`, { method: "POST", body: form }),
      "A demo report",
    );
    filed += 1;
  }

  const invites = await mint(INVITE_COUNT);
  // Check the log and sign a checkpoint now, so a fresh dashboard shows the
  // demo reports as checked instead of "0 entries" until the first scheduled
  // run, and a receipt has a checkpoint to point at. Both are niceties: a
  // failure warns and the seed still prints its invite links.
  for (const [path, what] of [
    ["/v1/integrity/check", "The integrity check"],
    ["/v1/checkpoints", "Signing a checkpoint"],
  ] as const) {
    const answer = await fetch(`${api}${path}`, {
      method: "POST",
      headers: asAdmin,
    }).catch(() => null);
    if (!answer?.ok) {
      process.stderr.write(
        `${what} did not run (status ${String(answer?.status ?? "none")}). The scheduled run catches up.\n`,
      );
    }
  }
  await fetch(`${api}/v1/session`, { method: "DELETE", headers: asAdmin });

  process.stdout.write(
    [
      "",
      "Plain Sight demo data is ready. All of it is synthetic.",
      "",
      `  Dashboard     ${dashboardUrl}`,
      `  Username      ${USERNAME}`,
      generated
        ? `  Password      ${password}   (shown once; random for this install)`
        : "  Password      the one in DEMO_ADMIN_PASSWORD",
      "",
      `  ${filed} typed reports wait in the queue, filed by a throwaway demo device.`,
      "  Their AI suggestions appear once the model service is running. On a first",
      "  Docker run that follows the model download. Until then, and with no model",
      '  service at all, they read "With the AI".',
      "",
      "Next step: enrol this browser as an observer. Open one of these links.",
      `Each works once and expires in ${lifetime(config.inviteTtlHours)}:`,
      ...invites.map((code) => `  ${observerUrl}/join#${code}`),
      "",
      "Then file a report in the observer app and review it on the dashboard.",
      "",
    ].join("\n"),
  );
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : "Demo seed failed."}\n`,
  );
  process.exit(1);
});
