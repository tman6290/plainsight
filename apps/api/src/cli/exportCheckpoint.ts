import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import pg from "pg";
import { shortFingerprint } from "@plainsight/shared";
import { REPO_ROOT, loadConfig } from "../config.js";
import { latestCheckpoint, signCheckpoint } from "../services/checkpoints.js";
import { loadServerKey, registerServerKey } from "../services/serverKey.js";

// Writes the latest signed checkpoint to a file, so the team can publish it
// outside the server: a commit in the public repo, a printout, a message to
// the observer group. A copy the server cannot reach is what makes a later
// rewrite of the log visible.
//
//   npm run checkpoint:export                 writes var/checkpoints/checkpoint-<seq>.json
//   npm run checkpoint:export -- out.json     writes that file
//   npm run checkpoint:export -- --sign       signs the head first, then writes

const args = process.argv.slice(2);
const signFirst = args.includes("--sign");
const target = args.find((arg) => !arg.startsWith("--"));

const config = loadConfig();
const pool = new pg.Pool({ connectionString: config.databaseUrl });
try {
  if (signFirst) {
    const key = loadServerKey(config.serverSigningKeyPath);
    await registerServerKey(pool, key);
    const signed = await signCheckpoint(pool, key);
    console.log(
      signed
        ? `Signed a new checkpoint at entry ${signed.checkpoint.seq}.`
        : "Nothing new to sign since the last checkpoint.",
    );
  }
  const checkpoint = await latestCheckpoint(pool);
  if (!checkpoint) {
    console.error(
      "No checkpoint yet. Start the API, or run this command with --sign.",
    );
    process.exitCode = 1;
  } else {
    // Relative paths resolve against the folder the command was typed in.
    const path = target
      ? resolve(process.env["INIT_CWD"] ?? process.cwd(), target)
      : resolve(
          REPO_ROOT,
          "var",
          "checkpoints",
          `checkpoint-${checkpoint.checkpoint.seq}.json`,
        );
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(checkpoint, null, 2)}\n`);
    console.log(`Checkpoint written to ${path}`);
    console.log(
      `Covers entries 1 to ${checkpoint.checkpoint.seq}, signed ${checkpoint.checkpoint.issued_at}`,
    );
    console.log(`Head ${shortFingerprint(checkpoint.checkpoint.head_hash)}`);
  }
} finally {
  await pool.end();
}
