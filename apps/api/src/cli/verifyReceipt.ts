import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "../config.js";
import {
  decodeSignedReceipt,
  fetchReceiptEvidence,
  shortFingerprint,
  verifyReceipt,
  verifyReceiptSignature,
} from "@plainsight/shared";

// Verifies a receipt against a running API, the way the observer app's
// verify page does. It trusts nothing the API says: it checks the server's
// signature, finds the log entry the receipt names, and recomputes the chain
// from that entry to the latest checkpoint.
//
//   npm run receipt:verify -- receipt.json
//   npm run receipt:verify -- "<pasted receipt, compact form or verify link>"
//   npm run receipt:verify -- receipt.json --api https://example.org
//   npm run receipt:verify -- receipt.json --key <server_key_id you trust>
//
// It prints no report text: a receipt holds none.

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};
const input = args.find(
  (arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--"),
);
loadEnvFile();
const api = (
  flag("--api") ?? `http://localhost:${process.env["API_PORT"] ?? "4000"}`
).replace(/\/+$/, "");
const trustedKey = flag("--key");

function fail(message: string): never {
  console.error(`NOT VERIFIED. ${message}`);
  process.exit(1);
}

if (!input) fail("Pass a receipt: a file, the pasted text, or a verify link.");
const path = resolve(process.env["INIT_CWD"] ?? process.cwd(), input);
const text = existsSync(path) ? readFileSync(path, "utf8") : input;
const signed = decodeSignedReceipt(text);
if (!signed) fail("This is not a receipt.");
const { receipt } = signed;

console.log(`Report      ${receipt.report_id}`);
console.log(`Received    ${receipt.received_at}`);
console.log(`Log entry   #${receipt.audit_seq}`);
console.log(`Fingerprint ${shortFingerprint(receipt.payload_sha256)}`);

if (trustedKey && trustedKey !== receipt.server_key_id)
  fail("The receipt names another server key than the one you trust.");

const evidence = await fetchReceiptEvidence(api, signed).catch(() =>
  fail(`Could not reach the API at ${api}.`),
);
const keys = trustedKey
  ? evidence.keys.filter((key) => key.server_key_id === trustedKey)
  : evidence.keys;

const signature = await verifyReceiptSignature(signed, keys);
if (signature !== "ok")
  fail(
    signature === "unknown_key"
      ? "The server does not list the key that signed this receipt."
      : "The server's signature on this receipt does not verify.",
  );
console.log("1. The server key signed this receipt.");

const result = await verifyReceipt(
  signed,
  keys,
  evidence.checkpoint,
  evidence.entries,
);
if (!result.ok) {
  const reasons: Record<string, string> = {
    no_checkpoint: "The server has published no checkpoint yet.",
    bad_checkpoint: "The latest checkpoint's signature does not verify.",
    not_yet_covered:
      "The latest checkpoint is older than this receipt. Try again after the next checkpoint.",
    entry_missing: `The log holds no entry at position ${receipt.audit_seq}.`,
    entry_mismatch:
      "The log entry at that position does not match this receipt.",
    chain_broken:
      "The log between this receipt's entry and the latest checkpoint does not add up.",
  };
  fail(reasons[result.reason] ?? result.reason);
}
console.log(
  `2. Log entry #${receipt.audit_seq} holds this report id and this payload hash.`,
);
console.log(
  `3. The chain from that entry reaches the checkpoint at entry ${result.checkpoint.seq}, signed ${result.checkpoint.issued_at}.`,
);
console.log(
  trustedKey
    ? "VERIFIED against the server key you named."
    : `VERIFIED. Key ${shortFingerprint(receipt.server_key_id)} came from the server itself: compare it with a copy you got another way.`,
);
