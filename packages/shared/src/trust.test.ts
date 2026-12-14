import { beforeAll, describe, expect, it } from "vitest";
import { canonicalJson, sha256Hex, utf8Bytes } from "./canonical.js";
import { signCanonical, toBase64Url } from "./device.js";
import {
  auditEntryHash,
  checkpointConflict,
  decodeSignedReceipt,
  encodeSignedReceipt,
  serverKeyIdOf,
  shortFingerprint,
  verifyChain,
  verifyReceipt,
  verifyReceiptSignature,
  ZERO_HASH,
  type AuditEntry,
  type AuditEntryBody,
  type Checkpoint,
  type ReceiptV1,
  type ServerKey,
  type SignedCheckpoint,
  type SignedReceipt,
} from "./trust.js";

// A server key made for the test run (S8.4). Web Crypto only: this package
// carries no Node types.
async function makeServerKey() {
  const pair = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const spki = new Uint8Array(
    await globalThis.crypto.subtle.exportKey("spki", pair.publicKey),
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

async function buildChain(
  bodies: Omit<AuditEntryBody, "seq">[],
): Promise<AuditEntry[]> {
  const entries: AuditEntry[] = [];
  let prev = ZERO_HASH;
  for (const [index, rest] of bodies.entries()) {
    const body = { seq: index + 1, ...rest };
    const entry_hash = await auditEntryHash(prev, body);
    entries.push({ ...body, prev_hash: prev, entry_hash });
    prev = entry_hash;
  }
  return entries;
}

const REPORT_ID = "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a90";
const PAYLOAD_HASH = "ab".repeat(32);

function sampleBodies(count: number): Omit<AuditEntryBody, "seq">[] {
  return Array.from({ length: count }, (_, i) => ({
    event_type: i === 1 ? "report.received" : "device.enrolled",
    subject_id: i === 1 ? REPORT_ID : `${i}`.padStart(64, "0"),
    payload:
      i === 1 ? { payload_sha256: PAYLOAD_HASH, signature: "s" } : { n: i },
    created_at: new Date(Date.UTC(2026, 11, 2, 9, 0, 0, i)).toISOString(),
  }));
}

describe("audit entry hash", () => {
  it("is SHA-256 over 32 raw prev_hash bytes, then the canonical JSON of the five fields", async () => {
    const body: AuditEntryBody = {
      seq: 1,
      event_type: "device.enrolled",
      subject_id: "cd".repeat(32),
      payload: { z: 1, a: "x" },
      created_at: "2026-12-02T09:00:00.000Z",
    };
    // Written out by hand, keys in RFC 8785 order, independent of the code under test.
    const canonical =
      '{"created_at":"2026-12-02T09:00:00.000Z","event_type":"device.enrolled",' +
      '"payload":{"a":"x","z":1},"seq":1,"subject_id":"' +
      "cd".repeat(32) +
      '"}';
    const text = utf8Bytes(canonical);
    const bytes = new Uint8Array(32 + text.length);
    bytes.set(text, 32);
    const expected = await sha256Hex(bytes);
    expect(await auditEntryHash(ZERO_HASH, body)).toBe(expected);
  });

  it("refuses a prev_hash that is not 64 hex characters", async () => {
    await expect(
      auditEntryHash("00", {
        seq: 1,
        event_type: "x",
        subject_id: "",
        payload: {},
        created_at: "2026-12-02T09:00:00.000Z",
      }),
    ).rejects.toThrow(TypeError);
  });
});

describe("verifyChain", () => {
  it("verifies a chain of 1,000 entries", async () => {
    const chain = await buildChain(sampleBodies(1000));
    const result = await verifyChain(chain);
    expect(result).toEqual({
      ok: true,
      count: 1000,
      head_hash: chain[999]?.entry_hash,
    });
  });

  it("fails at the right seq when one byte changes in any field of any entry", async () => {
    const chain = await buildChain(sampleBodies(40));
    const flip = (text: string) =>
      (text.startsWith("0") ? "1" : "0") + text.slice(1);
    const edits: ((entry: AuditEntry) => AuditEntry)[] = [
      (e) => ({ ...e, event_type: `${e.event_type}x` }),
      (e) => ({ ...e, subject_id: flip(e.subject_id) }),
      (e) => ({ ...e, payload: { ...e.payload, n: 999_999 } }),
      (e) => ({ ...e, created_at: "2026-12-02T09:00:01.000Z" }),
      (e) => ({ ...e, entry_hash: flip(e.entry_hash) }),
      (e) => ({ ...e, prev_hash: flip(e.prev_hash) }),
    ];
    for (const seq of [1, 2, 17, 40]) {
      for (const edit of edits) {
        const changed = chain.map((entry) =>
          entry.seq === seq ? edit(entry) : entry,
        );
        const result = await verifyChain(changed);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.broken_seq).toBe(seq);
      }
    }
  });

  it("names the gap when an entry is missing, and the swap when two trade places", async () => {
    const chain = await buildChain(sampleBodies(10));
    const missing = chain.filter((entry) => entry.seq !== 6);
    expect(await verifyChain(missing)).toEqual({
      ok: false,
      broken_seq: 6,
      reason: "seq_gap",
    });
    const swapped = [...chain];
    [swapped[2], swapped[3]] = [
      swapped[3] as AuditEntry,
      swapped[2] as AuditEntry,
    ];
    const result = await verifyChain(swapped);
    expect(result).toMatchObject({ ok: false, broken_seq: 3 });
  });

  it("catches an edit even when the editor recomputes that entry's own hash", async () => {
    const chain = await buildChain(sampleBodies(5));
    const target = chain[2] as AuditEntry;
    const forged = { ...target, payload: { n: 12345 } };
    forged.entry_hash = await auditEntryHash(forged.prev_hash, forged);
    const changed = chain.map((entry) => (entry.seq === 3 ? forged : entry));
    // The next entry still points at the old hash.
    expect(await verifyChain(changed)).toEqual({
      ok: false,
      broken_seq: 4,
      reason: "prev_hash_mismatch",
    });
  });
});

describe("receipt", () => {
  let server: Awaited<ReturnType<typeof makeServerKey>>;
  beforeAll(async () => {
    server = await makeServerKey();
  });

  async function fixture() {
    const chain = await buildChain(sampleBodies(6));
    const entry = chain[1] as AuditEntry;
    const receipt: ReceiptV1 = {
      v: 1,
      report_id: REPORT_ID,
      payload_sha256: PAYLOAD_HASH,
      received_at: "2026-12-02T09:00:00.001Z",
      audit_seq: 2,
      audit_entry_hash: entry.entry_hash,
      server_key_id: server.id,
    };
    const signed: SignedReceipt = {
      receipt,
      signature: await server.sign(receipt),
    };
    const body: Checkpoint = {
      seq: 5,
      head_hash: (chain[4] as AuditEntry).entry_hash,
      issued_at: "2026-12-02T09:15:00.000Z",
    };
    const checkpoint: SignedCheckpoint = {
      checkpoint: body,
      server_key_id: server.id,
      signature: await server.sign(body),
    };
    return { chain, signed, checkpoint, segment: chain.slice(1, 5) };
  }

  it("verifies: signature, entry, and the chain up to the checkpoint", async () => {
    const { signed, checkpoint, segment } = await fixture();
    expect(await verifyReceiptSignature(signed, [server.key])).toBe("ok");
    expect(
      await verifyReceipt(signed, [server.key], checkpoint, segment),
    ).toEqual({ ok: true, checkpoint: checkpoint.checkpoint });
  });

  it("fails after any field of the receipt changes", async () => {
    const { signed, checkpoint, segment } = await fixture();
    const other = "cd".repeat(32);
    const changes: Partial<ReceiptV1>[] = [
      { report_id: "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a91" },
      { payload_sha256: other },
      { received_at: "2026-12-02T09:00:00.002Z" },
      { audit_seq: 3 },
      { audit_entry_hash: other },
      { server_key_id: other },
    ];
    for (const change of changes) {
      const tampered: SignedReceipt = {
        receipt: { ...signed.receipt, ...change },
        signature: signed.signature,
      };
      const result = await verifyReceipt(
        tampered,
        [server.key],
        checkpoint,
        segment,
      );
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(["bad_signature", "unknown_key"]).toContain(result.reason);
    }
    const badSignature: SignedReceipt = {
      receipt: signed.receipt,
      signature: `${signed.signature.startsWith("A") ? "B" : "A"}${signed.signature.slice(1)}`,
    };
    expect(await verifyReceiptSignature(badSignature, [server.key])).toBe(
      "bad_signature",
    );
  });

  it("refuses a receipt signed by another key that claims this key's id", async () => {
    const { signed, checkpoint, segment } = await fixture();
    const stranger = await makeServerKey();
    const forged: SignedReceipt = {
      receipt: signed.receipt,
      signature: await stranger.sign(signed.receipt),
    };
    expect(
      await verifyReceipt(forged, [server.key], checkpoint, segment),
    ).toEqual({ ok: false, reason: "bad_signature" });
    // A key list where the id does not match the key it sits beside.
    const lying: ServerKey = { ...stranger.key, server_key_id: server.id };
    expect(await verifyReceiptSignature(forged, [lying])).toBe("bad_signature");
  });

  it("fails when the log entry no longer matches, or the chain to the checkpoint breaks", async () => {
    const { signed, checkpoint, segment } = await fixture();
    const keys = [server.key];
    expect(await verifyReceipt(signed, keys, null, segment)).toEqual({
      ok: false,
      reason: "no_checkpoint",
    });
    expect(await verifyReceipt(signed, keys, checkpoint, [])).toEqual({
      ok: false,
      reason: "entry_missing",
    });
    const first = segment[0] as AuditEntry;
    const rewritten = [
      {
        ...first,
        payload: { ...first.payload, payload_sha256: "ee".repeat(32) },
      },
      ...segment.slice(1),
    ];
    expect(await verifyReceipt(signed, keys, checkpoint, rewritten)).toEqual({
      ok: false,
      reason: "entry_mismatch",
    });
    const third = segment[2] as AuditEntry;
    const broken = segment.map((entry) =>
      entry.seq === third.seq ? { ...third, subject_id: "x" } : entry,
    );
    expect(await verifyReceipt(signed, keys, checkpoint, broken)).toEqual({
      ok: false,
      reason: "chain_broken",
    });
    expect(
      await verifyReceipt(signed, keys, checkpoint, segment.slice(0, 3)),
    ).toEqual({ ok: false, reason: "chain_broken" });
    const early: SignedCheckpoint = {
      checkpoint: { ...checkpoint.checkpoint, seq: 1 },
      server_key_id: server.id,
      signature: await server.sign({ ...checkpoint.checkpoint, seq: 1 }),
    };
    expect(await verifyReceipt(signed, keys, early, segment)).toEqual({
      ok: false,
      reason: "not_yet_covered",
    });
    const unsigned: SignedCheckpoint = {
      ...checkpoint,
      checkpoint: { ...checkpoint.checkpoint, head_hash: "ff".repeat(32) },
    };
    expect(await verifyReceipt(signed, keys, unsigned, segment)).toEqual({
      ok: false,
      reason: "bad_checkpoint",
    });
  });

  it("travels as text: compact form, verify link, or JSON", async () => {
    const { signed } = await fixture();
    const compact = encodeSignedReceipt(signed);
    expect(compact).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeSignedReceipt(compact)).toEqual(signed);
    expect(
      decodeSignedReceipt(`https://observer.example/verify#${compact}`),
    ).toEqual(signed);
    expect(decodeSignedReceipt(JSON.stringify(signed, null, 2))).toEqual(
      signed,
    );
    expect(decodeSignedReceipt("not a receipt")).toBeNull();
    expect(
      decodeSignedReceipt(JSON.stringify({ ...signed, extra: 1 })),
    ).toBeNull();
  });
});

describe("server key id and fingerprint", () => {
  it("is the hex SHA-256 of the SPKI bytes", async () => {
    const spki = new Uint8Array([1, 2, 3]);
    expect(await serverKeyIdOf(spki)).toBe(
      "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
    );
  });

  it("shows twelve characters in three groups", () => {
    expect(shortFingerprint("9f3a71c2d04e" + "0".repeat(52))).toBe(
      "9F3A 71C2 D04E",
    );
  });
});

describe("checkpointConflict (S4.8)", () => {
  const at = (seq: number, head: string): Checkpoint => ({
    seq,
    head_hash: head.repeat(32),
    issued_at: "2026-12-02T09:15:00.000Z",
  });

  it("accepts a newer checkpoint and a repeat of a stored one", () => {
    const stored = [at(5, "aa"), at(9, "bb")];
    expect(checkpointConflict(stored, at(12, "cc"))).toEqual({ kind: "none" });
    expect(checkpointConflict(stored, at(9, "bb"))).toEqual({ kind: "none" });
    expect(checkpointConflict([], at(1, "aa"))).toEqual({ kind: "none" });
  });

  it("warns on the same seq with another hash", () => {
    expect(checkpointConflict([at(5, "aa")], at(5, "ab"))).toEqual({
      kind: "fork",
      seq: 5,
    });
  });

  it("warns when the latest checkpoint sits behind one already seen", () => {
    expect(checkpointConflict([at(5, "aa"), at(9, "bb")], at(7, "cc"))).toEqual(
      { kind: "rollback", seq: 7, seen_seq: 9 },
    );
  });
});
