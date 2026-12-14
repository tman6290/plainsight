import { describe, expect, it } from "vitest";
import {
  auditEntryHash,
  canonicalJson,
  decodeSignedReceipt,
  encodeSignedReceipt,
  sha256Hex,
  signCanonical,
  toBase64Url,
  utf8Bytes,
  ZERO_HASH,
  type AuditEntry,
  type Checkpoint,
  type ReceiptV1,
  type ServerKey,
  type SignedCheckpoint,
  type SignedReceipt,
} from "@plainsight/shared";
import { buildQr } from "./qr.js";
import { memoryQueueStore, sendEntry, type QueueEntry } from "./queue.js";
import {
  checkReceipt,
  memoryTrustStore,
  mergeKeys,
  storedReceipt,
  syncCheckpoint,
  type TrustDeps,
} from "./trust.js";

// The phone's side of the trust layer: receipts verify with no network once
// the server key is cached, and a checkpoint that contradicts a kept one
// raises a warning (S4.8). A small server lives in memory for these tests.

const REPORT_ID = "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a90";

async function makeKey() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const spki = new Uint8Array(
    await crypto.subtle.exportKey("spki", pair.publicKey),
  );
  const id = await sha256Hex(spki);
  const key: ServerKey = {
    server_key_id: id,
    public_key: toBase64Url(spki),
    first_seen_at: "2026-12-02T08:00:00.000Z",
  };
  return {
    id,
    key,
    sign: (value: unknown) =>
      signCanonical(pair.privateKey, canonicalJson(value)),
  };
}

/** A server in memory: a log, a key, checkpoints, and the public routes. */
async function makeServer() {
  const key = await makeKey();
  const log: AuditEntry[] = [];
  let latest: SignedCheckpoint | null = null;
  let online = true;
  let requests = 0;

  async function append(
    event_type: string,
    subject_id: string,
    payload: AuditEntry["payload"],
  ): Promise<AuditEntry> {
    const prev_hash = log[log.length - 1]?.entry_hash ?? ZERO_HASH;
    const body = {
      seq: log.length + 1,
      event_type,
      subject_id,
      payload,
      created_at: new Date(
        Date.UTC(2026, 11, 2, 9, 0, log.length),
      ).toISOString(),
    };
    const entry = {
      ...body,
      prev_hash,
      entry_hash: await auditEntryHash(prev_hash, body),
    };
    log.push(entry);
    return entry;
  }

  async function receive(reportId: string, payloadHash: string) {
    const entry = await append("report.received", reportId, {
      payload_sha256: payloadHash,
      signature: "s",
      received_at: "2026-12-02T09:00:00.000Z",
    });
    const receipt: ReceiptV1 = {
      v: 1,
      report_id: reportId,
      payload_sha256: payloadHash,
      received_at: "2026-12-02T09:00:00.000Z",
      audit_seq: entry.seq,
      audit_entry_hash: entry.entry_hash,
      server_key_id: key.id,
    };
    return { receipt, signature: await key.sign(receipt) };
  }

  async function checkpoint(): Promise<SignedCheckpoint> {
    const head = log[log.length - 1];
    if (!head) throw new Error("empty log");
    const body: Checkpoint = {
      seq: head.seq,
      head_hash: head.entry_hash,
      issued_at: "2026-12-02T10:30:00.000Z",
    };
    latest = {
      checkpoint: body,
      server_key_id: key.id,
      signature: await key.sign(body),
    };
    return latest;
  }

  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  const fetchImpl = (async (input: RequestInfo | URL) => {
    requests += 1;
    if (!online) throw new TypeError("offline");
    const url = new URL(String(input), "https://observer.test");
    if (url.pathname === "/v1/keys")
      return json({ current: key.id, keys: [key.key] });
    if (url.pathname === "/v1/checkpoint") return json({ checkpoint: latest });
    if (url.pathname === "/v1/audit/entries") {
      const from = Number(url.searchParams.get("from"));
      const to = Number(url.searchParams.get("to"));
      return json({
        entries: log.filter((entry) => entry.seq >= from && entry.seq <= to),
      });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;

  return {
    key,
    log,
    append,
    receive,
    checkpoint,
    fetch: fetchImpl,
    setOnline: (value: boolean) => void (online = value),
    setLatest: (value: SignedCheckpoint) => void (latest = value),
    requests: () => requests,
  };
}

async function setup() {
  const server = await makeServer();
  await server.append("device.enrolled", "d".repeat(64), {});
  const signed = await server.receive(REPORT_ID, "ab".repeat(32));
  await server.append("ai.output_attached", REPORT_ID, {});
  const deps: TrustDeps = {
    store: memoryTrustStore(),
    fetch: server.fetch,
    now: () => new Date("2026-12-02T11:00:00.000Z"),
  };
  return { server, signed, deps };
}

describe("checking a receipt on the phone", () => {
  it("verifies against the public log once a checkpoint covers the entry", async () => {
    const { server, signed, deps } = await setup();
    expect(await checkReceipt(deps, signed)).toEqual({
      kind: "awaiting_checkpoint",
    });
    const checkpoint = await server.checkpoint();
    expect(await checkReceipt(deps, signed)).toEqual({
      kind: "verified",
      checkpoint: checkpoint.checkpoint,
      keyFromServer: true,
    });
    // The phone kept the checkpoint it saw.
    expect(await deps.store.checkpoints()).toEqual([checkpoint]);
  });

  it("verifies the signature offline once the server key is cached", async () => {
    const { server, signed, deps } = await setup();
    await server.checkpoint();
    await syncCheckpoint(deps); // caches the key while online
    server.setOnline(false);
    const before = server.requests();

    // The phone knows it is offline: no request leaves at all.
    expect(await checkReceipt(deps, signed, false)).toEqual({
      kind: "signature_only",
    });
    expect(server.requests()).toBe(before);
    // The phone thinks it is online and the request fails: the same answer.
    expect(await checkReceipt(deps, signed, true)).toEqual({
      kind: "signature_only",
    });

    // A changed receipt fails offline too.
    const tampered: SignedReceipt = {
      receipt: { ...signed.receipt, payload_sha256: "cd".repeat(32) },
      signature: signed.signature,
    };
    expect(await checkReceipt(deps, tampered, false)).toEqual({
      kind: "failed",
      reason: "bad_signature",
    });
  });

  it("says so when it has never seen the key and has no network", async () => {
    const { server, signed, deps } = await setup();
    server.setOnline(false);
    expect(await checkReceipt(deps, signed, false)).toEqual({ kind: "no_key" });
    expect(await checkReceipt(deps, signed, true)).toEqual({ kind: "no_key" });
  });

  it("fails after any field of the receipt changes", async () => {
    const { server, signed, deps } = await setup();
    await server.checkpoint();
    await syncCheckpoint(deps);
    const changes: Partial<ReceiptV1>[] = [
      { report_id: "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a91" },
      { payload_sha256: "cd".repeat(32) },
      { received_at: "2026-12-02T09:00:00.001Z" },
      { audit_seq: 3 },
      { audit_entry_hash: "cd".repeat(32) },
    ];
    for (const change of changes) {
      const result = await checkReceipt(deps, {
        receipt: { ...signed.receipt, ...change },
        signature: signed.signature,
      });
      expect(result).toEqual({ kind: "failed", reason: "bad_signature" });
    }
  });

  it("keeps the key it cached: a server that later serves another key cannot pass a forged receipt", async () => {
    const { server, signed, deps } = await setup();
    await server.checkpoint();
    await syncCheckpoint(deps);
    const impostor = await makeKey();
    // The same key id, another key behind it.
    const lying: ServerKey = { ...impostor.key, server_key_id: server.key.id };
    const forged: SignedReceipt = {
      receipt: signed.receipt,
      signature: await impostor.sign(signed.receipt),
    };
    const merged = mergeKeys(await deps.store.keys(), [lying]);
    expect(merged).toEqual([server.key.key]);
    expect(await checkReceipt(deps, forged)).toEqual({
      kind: "failed",
      reason: "bad_signature",
    });
  });

  it("raises the alarm when the log no longer holds the receipt's entry", async () => {
    const { server, signed, deps } = await setup();
    await server.checkpoint();
    const entry = server.log[1] as AuditEntry;
    entry.payload = { ...entry.payload, payload_sha256: "ee".repeat(32) };
    expect(await checkReceipt(deps, signed)).toEqual({
      kind: "failed",
      reason: "entry_mismatch",
    });
  });
});

describe("S4.8: the phone keeps each checkpoint and warns on a conflict", () => {
  it("stores each checkpoint it sees when it syncs", async () => {
    const { server, deps } = await setup();
    expect(await syncCheckpoint(deps)).toEqual({
      kind: "ok",
      checkpoint: null,
    });
    const first = await server.checkpoint();
    expect(await syncCheckpoint(deps)).toEqual({
      kind: "ok",
      checkpoint: first,
    });
    await server.append("device.enrolled", "e".repeat(64), {});
    const second = await server.checkpoint();
    await syncCheckpoint(deps);
    await syncCheckpoint(deps); // the same one again: no duplicate, no warning
    expect(
      (await deps.store.checkpoints()).map((item) => item.checkpoint.seq),
    ).toEqual([first.checkpoint.seq, second.checkpoint.seq]);
    expect(await deps.store.warning()).toBeNull();
  });

  it("warns when a checkpoint has the same seq and another hash", async () => {
    const { server, deps } = await setup();
    const kept = await server.checkpoint();
    await syncCheckpoint(deps);
    // The server rewrites history and signs the same position again.
    const body: Checkpoint = { ...kept.checkpoint, head_hash: "ff".repeat(32) };
    server.setLatest({
      checkpoint: body,
      server_key_id: server.key.id,
      signature: await server.key.sign(body),
    });
    const result = await syncCheckpoint(deps);
    expect(result).toEqual({
      kind: "conflict",
      warning: {
        kind: "fork",
        seq: kept.checkpoint.seq,
        noticed_at: "2026-12-02T11:00:00.000Z",
      },
    });
    // Both checkpoints stay on the phone as evidence, and so does the warning.
    expect(await deps.store.checkpoints()).toHaveLength(2);
    expect((await deps.store.warning())?.kind).toBe("fork");
  });

  it("warns when the latest checkpoint has a lower seq than one seen before", async () => {
    const { server, deps } = await setup();
    const early = await server.checkpoint();
    await server.append("device.enrolled", "e".repeat(64), {});
    await server.checkpoint();
    await syncCheckpoint(deps);
    server.setLatest(early); // the log went backwards
    expect(await syncCheckpoint(deps)).toMatchObject({
      kind: "conflict",
      warning: { kind: "rollback", seq: early.checkpoint.seq },
    });
  });

  it("stores nothing from a checkpoint whose signature fails", async () => {
    const { server, deps } = await setup();
    const real = await server.checkpoint();
    server.setLatest({ ...real, checkpoint: { ...real.checkpoint, seq: 99 } });
    expect(await syncCheckpoint(deps)).toEqual({ kind: "bad_signature" });
    expect(await deps.store.checkpoints()).toEqual([]);
  });

  it("reports offline and keeps what it has", async () => {
    const { server, deps } = await setup();
    await server.checkpoint();
    await syncCheckpoint(deps);
    server.setOnline(false);
    expect(await syncCheckpoint(deps)).toEqual({ kind: "offline" });
    expect(await deps.store.checkpoints()).toHaveLength(1);
  });
});

describe("the receipt beside the report", () => {
  const entry = async (): Promise<QueueEntry> => ({
    report_id: REPORT_ID,
    payload: canonicalJson({ report_id: REPORT_ID, text: "Zanzibar-marker" }),
    signature: "s",
    audio: null,
    attempts: 0,
    next_try_at: 0,
    error_code: null,
  });

  async function send(answer: unknown) {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(answer), { status: 201 })) as typeof fetch;
    try {
      return await sendEntry(await entry());
    } finally {
      globalThis.fetch = original;
    }
  }

  it("keeps the signed receipt from the server's answer, and no report text", async () => {
    const queued = await entry();
    const hash = await sha256Hex(utf8Bytes(queued.payload));
    const { server } = await setup();
    const signed = await server.receive(REPORT_ID, hash);
    const result = await send({
      report: {
        report_id: REPORT_ID,
        payload_sha256: hash,
        received_at: signed.receipt.received_at,
        status: "received",
      },
      ...signed,
    });
    expect(result.kind).toBe("sent");
    if (result.kind !== "sent") return;
    expect(result.ack.receipt).toEqual(signed);
    expect(result.ack.receipt_matches).toBe(true);
    expect(JSON.stringify(result.ack)).not.toContain("Zanzibar");

    const store = memoryQueueStore();
    await store.putAck(result.ack);
    expect(await storedReceipt(REPORT_ID, store.acks)).toEqual(signed);
    expect(await storedReceipt("another-id", store.acks)).toBeNull();
  });

  it("notes a receipt for other bytes than the phone sent", async () => {
    const { server } = await setup();
    const signed = await server.receive(REPORT_ID, "cd".repeat(32));
    const result = await send({
      report: {
        report_id: REPORT_ID,
        payload_sha256: "cd".repeat(32),
        received_at: signed.receipt.received_at,
        status: "received",
      },
      ...signed,
    });
    expect(result.kind === "sent" && result.ack.receipt_matches).toBe(false);
  });

  it("still confirms a report when an old server sends no receipt", async () => {
    const result = await send({
      report: {
        report_id: REPORT_ID,
        payload_sha256: "ab".repeat(32),
        received_at: "2026-12-02T09:00:00.000Z",
        status: "received",
      },
    });
    expect(result.kind).toBe("sent");
    if (result.kind === "sent") expect(result.ack.receipt).toBeUndefined();
  });

  it("fits a QR code as a verify link that decodes back to the receipt", async () => {
    const { server } = await setup();
    const signed = await server.receive(REPORT_ID, "ab".repeat(32));
    const link = `https://observer.example/verify#${encodeSignedReceipt(signed)}`;
    expect(decodeSignedReceipt(link)).toEqual(signed);
    const qr = buildQr(link);
    // A scannable size on a phone screen: under 110 modules a side.
    expect(qr.size).toBeLessThan(110);
    expect(qr.path.startsWith("M")).toBe(true);
    expect(link).not.toContain("?");
  });
});
