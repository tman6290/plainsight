import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import packageJson from "../package.json" with { type: "json" };

export const REPO_ROOT = resolve(
  fileURLToPath(new URL("../../../", import.meta.url)),
);
export const MIGRATIONS_DIR = join(REPO_ROOT, "db", "migrations");
export const POLLING_UNITS_CSV = join(
  REPO_ROOT,
  "data",
  "starter",
  "polling_units_synthetic.csv",
);

/** Reads the repo's .env once. Variables already set in the shell win. */
export function loadEnvFile(): void {
  const path = join(REPO_ROOT, ".env");
  if (existsSync(path)) process.loadEnvFile(path);
}

const envSchema = z.object({
  // The owner's login. The API server runs without it when API_DATABASE_URL is
  // set, so a container that faces requests need not hold it (S10.2).
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a postgres:// URL")
    .optional(),
  // The API's own login, with fewer rights than the owner (S10.2).
  API_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//)
    .optional(),
  TEST_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//)
    .optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  // The interface the API binds to. 127.0.0.1 on a laptop. A container sets
  // 0.0.0.0, and Compose publishes no port for it.
  API_HOST: z.string().min(1).default("127.0.0.1"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173,http://localhost:5174"),
  AUDIO_DIR: z.string().min(1).default("./var/audio"),
  FFPROBE_PATH: z.string().min(1).default("ffprobe"),
  REPORTS_PER_MINUTE: z.coerce.number().int().min(1).default(120),
  DEVICE_REPORTS_PER_MINUTE: z.coerce.number().int().min(1).default(20),
  ENROLMENTS_PER_MINUTE: z.coerce.number().int().min(1).default(30),
  SIGN_INS_PER_MINUTE: z.coerce.number().int().min(1).default(30),
  INVITE_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  AI_SERVICE_URL: z
    .string()
    .regex(/^https?:\/\//)
    .default("http://localhost:8000"),
  AI_WORKER: z.enum(["true", "false"]).default("true"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).default(180_000),
  SERVER_SIGNING_KEY_PATH: z
    .string()
    .min(1)
    .default("./var/keys/server-p256.pem"),
  CHECKPOINT_INTERVAL_MINUTES: z.coerce.number().min(0.1).default(15),
  TAMPER_CHECK_INTERVAL_MINUTES: z.coerce.number().min(0.1).default(15),
  PUBLIC_READS_PER_MINUTE: z.coerce.number().int().min(1).default(600),
  AUDIO_RETENTION_HOURS: z.coerce.number().min(0).max(720).default(24),
  AUDIO_SWEEP_INTERVAL_MINUTES: z.coerce.number().min(0.1).default(5),
  CORROBORATION_WINDOW_MINUTES: z.coerce.number().min(1).max(1440).default(60),
  DEVICE_STATUS_READS_PER_MINUTE: z.coerce.number().int().min(1).default(30),
});

export interface Config {
  version: string;
  /** The API's connection: API_DATABASE_URL, or the owner's when that is unset. */
  databaseUrl: string;
  /** The owner's connection, for migrations and command-line tools. Reading it throws when DATABASE_URL is unset. */
  ownerDatabaseUrl: string;
  /** False when the API runs as the owner: fine on a laptop, never on a host. */
  apiRoleSeparate: boolean;
  port: number;
  /** The interface the API listens on. */
  host: string;
  /** Exact origins allowed by CORS. No wildcard (S3.6). */
  corsOrigins: string[];
  /** Absolute path, outside any web root (S3.4). */
  audioDir: string;
  ffprobePath: string;
  /** A cap on uploads for the whole API, beside the per-device one. */
  reportsPerMinute: number;
  /** Reports one device may file in a minute (S3.5). */
  deviceReportsPerMinute: number;
  /** Enrolment attempts in a minute, for the whole API (S1.7). */
  enrolmentsPerMinute: number;
  /** Sign-in attempts in a minute, for the whole API (S2.3). */
  signInsPerMinute: number;
  /** How long an invite lasts (S1.2). */
  inviteTtlHours: number;
  /** The AI service. Internal network only (S6.1). */
  aiServiceUrl: string;
  /** False leaves jobs queued, for a setup with no AI service. */
  aiWorker: boolean;
  aiTimeoutMs: number;
  /** Absolute path of the server signing key. Outside the repo (S4.7). */
  serverSigningKeyPath: string;
  /** How often the server signs the head of the log (S4.8). */
  checkpointIntervalMinutes: number;
  /** How often the tamper check runs by itself (S4.6). */
  tamperCheckIntervalMinutes: number;
  /** A cap on the public trust routes, for the whole API. */
  publicReadsPerMinute: number;
  /** Hours a recording stays after the first review (S5.4). 0 for a demo. */
  audioRetentionHours: number;
  /** How often the API looks for recordings to delete. */
  audioSweepIntervalMinutes: number;
  /** Reports from one unit and category link inside this window. */
  corroborationWindowMinutes: number;
  /** Status reads one device may make in a minute (S3.5). */
  deviceStatusReadsPerMinute: number;
  logRequests: boolean;
}

export function readEnv(): z.infer<typeof envSchema> {
  loadEnvFile();
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    // Name the variables, never their values.
    const names = parsed.error.issues
      .map((issue) => issue.path.join("."))
      .join(", ");
    throw new Error(
      `Invalid or missing environment variables: ${names}. See .env.example.`,
    );
  }
  return parsed.data;
}

function ownerUrl(url: string | undefined): string {
  if (url !== undefined) return url;
  throw new Error(
    "Invalid or missing environment variables: DATABASE_URL. See .env.example.",
  );
}

export function loadConfig(): Config {
  const env = readEnv();
  const origins = env.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (origins.includes("*"))
    throw new Error("CORS_ORIGINS must list exact origins, not *");
  return {
    version: packageJson.version,
    databaseUrl: env.API_DATABASE_URL ?? ownerUrl(env.DATABASE_URL),
    get ownerDatabaseUrl() {
      return ownerUrl(env.DATABASE_URL);
    },
    apiRoleSeparate:
      env.API_DATABASE_URL !== undefined &&
      env.API_DATABASE_URL !== env.DATABASE_URL,
    port: env.API_PORT,
    host: env.API_HOST,
    corsOrigins: origins,
    audioDir: isAbsolute(env.AUDIO_DIR)
      ? env.AUDIO_DIR
      : resolve(REPO_ROOT, env.AUDIO_DIR),
    ffprobePath: env.FFPROBE_PATH,
    reportsPerMinute: env.REPORTS_PER_MINUTE,
    deviceReportsPerMinute: env.DEVICE_REPORTS_PER_MINUTE,
    enrolmentsPerMinute: env.ENROLMENTS_PER_MINUTE,
    signInsPerMinute: env.SIGN_INS_PER_MINUTE,
    inviteTtlHours: env.INVITE_TTL_HOURS,
    aiServiceUrl: env.AI_SERVICE_URL,
    aiWorker: env.AI_WORKER === "true",
    aiTimeoutMs: env.AI_TIMEOUT_MS,
    serverSigningKeyPath: isAbsolute(env.SERVER_SIGNING_KEY_PATH)
      ? env.SERVER_SIGNING_KEY_PATH
      : resolve(REPO_ROOT, env.SERVER_SIGNING_KEY_PATH),
    checkpointIntervalMinutes: env.CHECKPOINT_INTERVAL_MINUTES,
    tamperCheckIntervalMinutes: env.TAMPER_CHECK_INTERVAL_MINUTES,
    publicReadsPerMinute: env.PUBLIC_READS_PER_MINUTE,
    audioRetentionHours: env.AUDIO_RETENTION_HOURS,
    audioSweepIntervalMinutes: env.AUDIO_SWEEP_INTERVAL_MINUTES,
    corroborationWindowMinutes: env.CORROBORATION_WINDOW_MINUTES,
    deviceStatusReadsPerMinute: env.DEVICE_STATUS_READS_PER_MINUTE,
    logRequests: true,
  };
}

/** The test database: TEST_DATABASE_URL, or DATABASE_URL with `_test` added to the name. */
export function testDatabaseUrl(): string {
  const env = readEnv();
  if (env.TEST_DATABASE_URL) return env.TEST_DATABASE_URL;
  const url = new URL(ownerUrl(env.DATABASE_URL));
  url.pathname = `${url.pathname}_test`;
  return url.toString();
}
