import pg from "pg";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./log.js";
import { createHttpAiClient } from "./services/aiClient.js";
import { sweepAudio } from "./services/audioRetention.js";
import { signCheckpoint } from "./services/checkpoints.js";
import { createJobWorker } from "./services/jobs.js";
import { loadServerKey, registerServerKey } from "./services/serverKey.js";
import {
  azureSettingsFromEnv,
  createAzureProvider,
} from "./services/stt/azure.js";
import { createLocalProvider } from "./services/stt/local.js";
import {
  createProviderSelector,
  sttSettingsFromEnv,
} from "./services/stt/select.js";
import { createIntegrityService } from "./services/tamper.js";

const config = loadConfig();
const logger = createLogger();
const pool = new pg.Pool({ connectionString: config.databaseUrl });
pool.on("error", (error) =>
  logger.error("db_pool_error", { name: error.name }),
);

if (!config.apiRoleSeparate) logger.error("api_runs_as_database_owner", {});

// The server signing key: a file outside the repo (S4.7). Its public half
// goes into the database once, so old receipts stay verifiable.
const serverKey = loadServerKey(config.serverSigningKeyPath);
await registerServerKey(pool, serverKey);
const integrity = createIntegrityService({ pool, logger });

const app = createApp({ config, pool, logger, serverKey, integrity });

// Bound to this machine by default. The front-end dev servers, or the web
// container in Compose, proxy /v1 here.
const server = app.listen(config.port, config.host, () => {
  logger.info("api_listening", {
    port: config.port,
    version: config.version,
  });
});

// The AI worker shares this process for now (prompt 03). It takes a pool, a
// client and the audio folder, so it can move out later.
const ai = createHttpAiClient(config.aiServiceUrl, config.aiTimeoutMs);
const worker = createJobWorker({
  pool,
  ai,
  // Who transcribes a recording (STT_PROVIDER). Unset: the model service.
  stt: createProviderSelector({
    fallback: createLocalProvider(ai),
    // Usable only with both AZURE_SPEECH_ variables set, and used only when
    // STT_PROVIDER or a language override names it.
    providers: [createAzureProvider(azureSettingsFromEnv(process.env))],
    settings: sttSettingsFromEnv(process.env),
    logger,
  }),
  audioDir: config.audioDir,
  logger,
});
if (config.aiWorker) worker.start();

// The trust layer's two schedules (S4.6, S4.8): sign the head of the log,
// and run the tamper check. Both also run once at start.
const every = (minutes: number, name: string, work: () => Promise<unknown>) => {
  const run = (): void => {
    work().catch(() => logger.error(name, {}));
  };
  run();
  return setInterval(run, minutes * 60_000);
};
const timers = [
  every(config.checkpointIntervalMinutes, "checkpoint_failed", async () => {
    const signed = await signCheckpoint(pool, serverKey);
    if (signed)
      logger.info("checkpoint_signed", { seq: signed.checkpoint.seq });
  }),
  every(config.tamperCheckIntervalMinutes, "tamper_check_error", () =>
    integrity.run(),
  ),
  // Recordings go once their report is reviewed and the window has passed (S5.4).
  every(config.audioSweepIntervalMinutes, "audio_sweep_failed", () =>
    sweepAudio({
      pool,
      audioDir: config.audioDir,
      retentionHours: config.audioRetentionHours,
      logger,
    }),
  ),
];

function shutdown(): void {
  for (const timer of timers) clearInterval(timer);
  server.close(() => {
    void worker
      .stop()
      .then(() => pool.end())
      .then(() => process.exit(0));
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
