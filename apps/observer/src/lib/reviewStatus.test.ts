import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  fromBase64Url,
  REPORT_STATUS_PATH,
  SIGNED_REQUEST_HEADERS,
  signCanonical,
  signedRequestBody,
  utf8Bytes,
} from "@plainsight/shared";
import type { Device } from "./device.js";
import type { KeyValueStore } from "./storage.js";
import { syncReviewStatus, type StatusDeps } from "./reviewStatus.js";

// The phone's side of S3.9 and S3.10: the request is signed by the device key
// over the method, the path, a time and a nonce, and the phone keeps a
// status per report and no text.

const REPORT_A = "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a90";
const REPORT_B = "0193a5b0-7c1e-7d3a-9f2b-4e5d6c7b8a91";

async function makeDevice() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  );
  const device: Device = {
    device_id: "d".repeat(64),
    persisted: true,
    sign: (canonical) => signCanonical(pair.privateKey, canonical),
  };
  return { device, publicKey: pair.publicKey };
}

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: (key) => data.get(key) ?? null,
    set: (key, value) => void data.set(key, value),
  };
}

const NOW = new Date("2026-12-05T09:30:00.000Z");

function deps(
  answer: () => Response | Promise<Response>,
  store = memoryStore(),
): StatusDeps & { requests: Request[]; store: ReturnType<typeof memoryStore> } {
  const requests: Request[] = [];
  return {
    store,
    requests,
    now: () => NOW,
    random: () => new Uint8Array(16).fill(7),
    fetch: (input, init) => {
      requests.push(
        new Request(new URL(String(input), "https://app.test"), init),
      );
      return Promise.resolve(answer());
    },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("syncReviewStatus", () => {
  it("signs method, path, time and nonce with the device key (S3.9)", async () => {
    const { device, publicKey } = await makeDevice();
    const test = deps(() => json({ reports: [] }));
    expect(await syncReviewStatus(device, test)).toEqual({
      kind: "ok",
      count: 0,
    });
    const request = test.requests[0];
    expect(request?.method).toBe("GET");
    expect(new URL(request?.url ?? "").pathname).toBe(REPORT_STATUS_PATH);
    expect(request?.credentials).toBe("omit");
    const header = (name: string) => request?.headers.get(name) ?? "";
    expect(header(SIGNED_REQUEST_HEADERS.device)).toBe(device.device_id);
    expect(header(SIGNED_REQUEST_HEADERS.timestamp)).toBe(NOW.toISOString());
    const nonce = header(SIGNED_REQUEST_HEADERS.nonce);
    expect(nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const signed = canonicalJson(
      signedRequestBody(
        REPORT_STATUS_PATH,
        device.device_id,
        NOW.toISOString(),
        nonce,
      ),
    );
    const raw = fromBase64Url(header(SIGNED_REQUEST_HEADERS.signature));
    expect(raw).not.toBeNull();
    expect(
      await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        publicKey,
        raw ?? new Uint8Array(),
        utf8Bytes(signed),
      ),
    ).toBe(true);
  });

  it("keeps a status and a reason code per report, and no text (S5.3)", async () => {
    const { device } = await makeDevice();
    const reports = [
      { report_id: REPORT_A, status: "confirmed", reason_code: null },
      { report_id: REPORT_B, status: "rejected", reason_code: "duplicate" },
    ];
    const test = deps(() => json({ reports }));
    await syncReviewStatus(device, test);
    const kept = test.store.data.get("ps.review.v1") ?? "";
    expect(JSON.parse(kept)).toEqual(reports);
    for (const item of JSON.parse(kept) as Record<string, unknown>[])
      expect(Object.keys(item).sort()).toEqual([
        "reason_code",
        "report_id",
        "status",
      ]);
  });

  it("refuses an answer with extra fields, and keeps the last status", async () => {
    const { device } = await makeDevice();
    const store = memoryStore();
    store.set("ps.review.v1", "[]");
    const sneaky = deps(
      () =>
        json({
          reports: [
            {
              report_id: REPORT_A,
              status: "confirmed",
              reason_code: null,
              text: "words",
            },
          ],
        }),
      store,
    );
    expect(await syncReviewStatus(device, sneaky)).toEqual({
      kind: "failed",
      code: "bad_response",
    });
    expect(store.data.get("ps.review.v1")).toBe("[]");
  });

  it("reports a refusal or no network without throwing", async () => {
    const { device } = await makeDevice();
    const revoked = deps(() =>
      json({ error: { code: "device_revoked", message: "Withdrawn." } }, 403),
    );
    expect(await syncReviewStatus(device, revoked)).toEqual({
      kind: "failed",
      code: "device_revoked",
    });
    const offline = deps(() => Promise.reject(new TypeError("offline")));
    expect(await syncReviewStatus(device, offline)).toEqual({
      kind: "failed",
      code: "network",
    });
  });
});
