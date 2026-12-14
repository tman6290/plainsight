import { describe, expect, it } from "vitest";
import {
  canonicalJson,
  reportPayloadV1Schema,
  sha256Hex,
  type PollingUnit,
  type ReportPayloadV1,
} from "@plainsight/shared";
import { createOutbox, type Draft, type Outbox } from "./outbox.js";
import { filterUnits, lgasOf, statesOf, wardsOf } from "./pollingUnits.js";
import {
  backoffMs,
  flushQueue,
  memoryQueueStore,
  type QueueEntry,
  type QueueStore,
  type SendResult,
} from "./queue.js";
import { normaliseAudioMime, formatClock } from "./recorder.js";
import type { KeyValueStore } from "./storage.js";

const unit: PollingUnit = {
  pu_id: "SIM-00317",
  zone: "North West",
  state: "Kano",
  lga: "Kano LGA-1",
  ward: "Kano L1-W1",
  settlement: "urban",
  network_coverage: "2G",
};

function memoryStore(): KeyValueStore & { dump(): string } {
  const map = new Map<string, string>();
  return {
    get: (key) => map.get(key) ?? null,
    set: (key, value) => void map.set(key, value),
    dump: () => [...map.values()].join("\n"),
  };
}

const DEVICE_ID = "d".repeat(64);
const sent = (entry: QueueEntry): SendResult => ({
  kind: "sent",
  ack: {
    report_id: entry.report_id,
    payload_sha256: "a".repeat(64),
    received_at: "2026-12-03T09:15:01.000Z",
  },
});
const offline: SendResult = { kind: "transient", code: "network" };

interface Harness {
  outbox: Outbox;
  posts: QueueEntry[];
  store: ReturnType<typeof memoryStore>;
  queue: QueueStore;
  clock: { ms: number };
  syncs: { count: number };
  /** What the next sends answer. The last one repeats. */
  answers: Array<SendResult | "sent">;
}

function harness(
  answers: Array<SendResult | "sent"> = ["sent"],
  shared: { store?: ReturnType<typeof memoryStore>; queue?: QueueStore } = {},
  enrolled = true,
): Harness {
  const store = shared.store ?? memoryStore();
  const queue = shared.queue ?? memoryQueueStore();
  const posts: QueueEntry[] = [];
  const clock = { ms: Date.parse("2026-12-03T09:15:00.000Z") };
  const syncs = { count: 0 };
  const outbox = createOutbox({
    store,
    queue,
    send: async (entry) => {
      posts.push(entry);
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return next === "sent" || next === undefined ? sent(entry) : next;
    },
    device: () =>
      enrolled
        ? {
            device_id: DEVICE_ID,
            persisted: true,
            sign: async (canonical) => `signed:${canonical.length}`,
          }
        : null,
    now: () => new Date(clock.ms),
    random: () => 1,
    requestSync: () => void (syncs.count += 1),
  });
  return { outbox, posts, store, queue, clock, syncs, answers };
}

const typedDraft: Draft = {
  unit,
  input_mode: "text",
  language_hint: "pcm",
  text: "  Dem never bring material reach here.  ",
  audio: null,
};

const voiceDraft = (): Draft => ({
  unit,
  input_mode: "voice",
  language_hint: "ha",
  text: null,
  audio: {
    blob: new Blob([new Uint8Array([1, 2, 3, 4])]),
    mime: "audio/webm;codecs=opus",
    seconds: 3.6,
  },
});

describe("outbox", () => {
  it("builds a valid v1 payload with the device id, signs its canonical form and marks the report sent", async () => {
    const { outbox, posts } = harness();
    const item = await outbox.submit(typedDraft);
    expect(item.status).toBe("sent");
    expect(posts).toHaveLength(1);
    const payload = reportPayloadV1Schema.parse(
      JSON.parse(posts[0]?.payload ?? ""),
    ) as ReportPayloadV1;
    expect(payload).toMatchObject({
      v: 1,
      report_id: item.report_id,
      device_id: DEVICE_ID,
      pu_id: "SIM-00317",
      input_mode: "text",
      text: "Dem never bring material reach here.",
      audio_sha256: null,
    });
    // The bytes that travel are the canonical bytes that were signed.
    expect(posts[0]?.payload).toBe(canonicalJson(payload));
    expect(posts[0]?.signature).toBe(`signed:${posts[0]?.payload.length}`);
  });

  it("hashes the audio bytes into the payload", async () => {
    const { outbox, posts } = harness();
    const item = await outbox.submit(voiceDraft());
    const payload = JSON.parse(posts[0]?.payload ?? "") as ReportPayloadV1;
    expect(payload.audio_sha256).toBe(
      await sha256Hex(new Uint8Array([1, 2, 3, 4])),
    );
    expect(item.seconds).toBe(4);
  });

  it("offline: the report waits on the phone, then sends the same signed bytes when the network returns", async () => {
    const h = harness([offline, "sent"]);
    const waiting = await h.outbox.submit(voiceDraft());
    expect(waiting).toMatchObject({ status: "waiting", can_retry: true });
    expect(await h.queue.all()).toHaveLength(1);
    expect(h.syncs.count).toBe(1); // Background Sync was asked for

    await h.outbox.flush(true); // the "online" event
    expect(h.outbox.list()[0]?.status).toBe("sent");
    expect(h.posts).toHaveLength(2);
    expect(h.posts[1]?.payload).toBe(h.posts[0]?.payload);
    expect(h.posts[1]?.signature).toBe(h.posts[0]?.signature);
  });

  it("S5.3: once the server confirms, the phone holds the status and the ack, and no text or audio", async () => {
    const h = harness();
    await h.outbox.submit(typedDraft);
    await h.outbox.submit(voiceDraft());
    expect(await h.queue.all()).toEqual([]);
    const acks = await h.queue.acks();
    expect(acks).toHaveLength(2);
    const kept = `${h.store.dump()}\n${JSON.stringify(acks)}`;
    expect(kept).not.toContain("material");
    expect(kept).not.toContain("signed:");
    expect(kept).toContain('"status":"sent"');
  });

  it("keeps no report text and no audio in localStorage while a report waits", async () => {
    const h = harness([offline]);
    await h.outbox.submit(typedDraft);
    expect(h.store.dump()).not.toContain("material");
    expect(h.store.dump()).toContain('"status":"waiting"');
  });

  it("survives a closed browser: a new outbox finds the queued report and sends it", async () => {
    const first = harness([offline]);
    const waiting = await first.outbox.submit(voiceDraft());
    expect(waiting.status).toBe("waiting");

    // The app starts again with the same storage and a working network.
    const second = harness(["sent"], {
      store: first.store,
      queue: first.queue,
    });
    expect(second.outbox.list()[0]?.status).toBe("waiting");
    await second.outbox.flush(true);
    expect(second.outbox.list()[0]).toMatchObject({
      report_id: waiting.report_id,
      status: "sent",
    });
    expect(second.posts[0]?.payload).toBe(first.posts[0]?.payload);
    expect(second.posts[0]?.audio).not.toBeNull();
  });

  it("picks up a report the service worker sent in the background", async () => {
    const h = harness([offline]);
    const waiting = await h.outbox.submit(typedDraft);
    // Background Sync runs the same flush from the worker.
    await flushQueue(
      { store: h.queue, send: async (entry) => sent(entry), now: () => 0 },
      { ignoreBackoff: true },
    );
    await h.outbox.refresh();
    expect(h.outbox.list()[0]).toMatchObject({
      report_id: waiting.report_id,
      status: "sent",
    });
  });

  it("a refused report shows as not sent and stays for a manual retry", async () => {
    const h = harness([
      { kind: "refused", status: 400, code: "captured_in_future" },
      "sent",
    ]);
    const failed = await h.outbox.submit(typedDraft);
    expect(failed).toMatchObject({
      status: "failed",
      can_retry: true,
      error_code: "captured_in_future",
    });
    await h.outbox.flush(true); // an automatic flush leaves it alone
    expect(h.posts).toHaveLength(1);
    const retried = await h.outbox.retry(failed.report_id);
    expect(retried?.status).toBe("sent");
  });

  it("a revoked phone gets a final answer and keeps its unsent report", async () => {
    const h = harness([
      { kind: "refused", status: 403, code: "device_revoked" },
    ]);
    const item = await h.outbox.submit(typedDraft);
    expect(item).toMatchObject({
      status: "failed",
      can_retry: false,
      error_code: "device_revoked",
    });
    expect(await h.queue.all()).toHaveLength(1);
  });

  it("drops the queued copy after a 409 conflict", async () => {
    const h = harness([
      { kind: "refused", status: 409, code: "report_conflict" },
    ]);
    const item = await h.outbox.submit(typedDraft);
    expect(item).toMatchObject({ status: "failed", can_retry: false });
    expect(await h.queue.all()).toEqual([]);
  });

  it("never rejects: a phone that cannot store the report says so and queues nothing", async () => {
    const broken = memoryQueueStore();
    broken.put = async () => {
      throw new Error("QuotaExceededError");
    };
    const h = harness(["sent"], { queue: broken });
    await expect(h.outbox.submit(typedDraft)).resolves.toMatchObject({
      status: "failed",
      error_code: "not_saved",
    });
    expect(h.outbox.list()).toEqual([]);
    expect(h.posts).toEqual([]);
  });

  it("files nothing before the phone is enrolled", async () => {
    const h = harness(["sent"], {}, false);
    const item = await h.outbox.submit(typedDraft);
    expect(item).toMatchObject({
      status: "failed",
      error_code: "not_enrolled",
    });
    expect(h.posts).toEqual([]);
  });

  it("notifies subscribers and lists newest first", async () => {
    const { outbox } = harness();
    let calls = 0;
    outbox.subscribe(() => (calls += 1));
    const first = await outbox.submit(typedDraft);
    const second = await outbox.submit(typedDraft);
    expect(calls).toBeGreaterThanOrEqual(4);
    expect(outbox.list().map((item) => item.report_id)).toEqual([
      second.report_id,
      first.report_id,
    ]);
  });

  it("marks a report lost when the browser cleared the queue behind it", async () => {
    const first = harness([offline]);
    await first.outbox.submit(typedDraft);
    const second = harness(["sent"], { store: first.store });
    await second.outbox.refresh();
    expect(second.outbox.list()[0]).toMatchObject({
      status: "failed",
      can_retry: false,
      error_code: "lost",
    });
  });
});

describe("offline queue", () => {
  const entry = (id: string, extra: Partial<QueueEntry> = {}): QueueEntry => ({
    report_id: id,
    payload: "{}",
    signature: "s",
    audio: null,
    attempts: 0,
    next_try_at: 0,
    error_code: null,
    ...extra,
  });

  it("backs off exponentially with jitter, up to 15 minutes", () => {
    expect(backoffMs(1, () => 1)).toBe(5_000);
    expect(backoffMs(1, () => 0)).toBe(2_500);
    expect(backoffMs(2, () => 1)).toBe(10_000);
    expect(backoffMs(4, () => 1)).toBe(40_000);
    expect(backoffMs(30, () => 1)).toBe(15 * 60_000);
  });

  it("sends oldest first and stops at the first lost connection", async () => {
    const store = memoryQueueStore();
    await store.put(entry("b"));
    await store.put(entry("a"));
    await store.put(entry("c"));
    const order: string[] = [];
    const summary = await flushQueue({
      store,
      now: () => 1_000,
      random: () => 1,
      send: async (item) => {
        order.push(item.report_id);
        return item.report_id === "a" ? sent(item) : offline;
      },
    });
    expect(order).toEqual(["a", "b"]);
    expect(summary).toEqual({ sent: 1, waiting: 2, refused: 0 });
    const left = await store.all();
    expect(left.find((item) => item.report_id === "b")).toMatchObject({
      attempts: 1,
      next_try_at: 6_000,
    });
    expect(left.find((item) => item.report_id === "c")?.attempts).toBe(0);
  });

  it("waits for the backoff, unless the network just came back", async () => {
    const store = memoryQueueStore();
    await store.put(entry("a", { attempts: 2, next_try_at: 9_000 }));
    let sends = 0;
    const deps = {
      store,
      now: () => 1_000,
      send: async (item: QueueEntry) => {
        sends += 1;
        return sent(item);
      },
    };
    await flushQueue(deps);
    expect(sends).toBe(0);
    await flushQueue(deps, { ignoreBackoff: true });
    expect(sends).toBe(1);
  });

  it("a lost response costs nothing: the retry sends the same id and the queue ends empty", async () => {
    const store = memoryQueueStore();
    await store.put(entry("a"));
    const seen: string[] = [];
    const answers: SendResult[] = [offline];
    const send = async (item: QueueEntry) => {
      seen.push(`${item.report_id}:${item.payload}:${item.signature}`);
      return answers.shift() ?? sent(item);
    };
    await flushQueue({ store, send, now: () => 0 });
    await flushQueue({ store, send, now: () => 0 }, { ignoreBackoff: true });
    expect(seen[0]).toBe(seen[1]);
    expect(await store.all()).toEqual([]);
    expect(await store.acks()).toHaveLength(1);
  });
});

describe("polling unit filters", () => {
  const units: PollingUnit[] = [
    unit,
    { ...unit, pu_id: "SIM-00318", ward: "Kano L1-W2" },
    { ...unit, pu_id: "SIM-00400", lga: "Kano LGA-2", ward: "Kano L2-W1" },
    {
      ...unit,
      pu_id: "SIM-00724",
      state: "Lagos",
      lga: "Lagos LGA-1",
      ward: "Lagos L1-W10",
    },
    {
      ...unit,
      pu_id: "SIM-00725",
      state: "Lagos",
      lga: "Lagos LGA-1",
      ward: "Lagos L1-W2",
    },
  ];

  it("lists states, LGAs and wards in natural order", () => {
    expect(statesOf(units)).toEqual(["Kano", "Lagos"]);
    expect(lgasOf(units, "Kano")).toEqual(["Kano LGA-1", "Kano LGA-2"]);
    expect(wardsOf(units, "Lagos", "Lagos LGA-1")).toEqual([
      "Lagos L1-W2",
      "Lagos L1-W10",
    ]);
  });

  it("narrows by place and by search words", () => {
    expect(
      filterUnits(units, { state: "Kano", lga: "Kano LGA-1" }).map(
        (u) => u.pu_id,
      ),
    ).toEqual(["SIM-00317", "SIM-00318"]);
    expect(filterUnits(units, { query: "317" }).map((u) => u.pu_id)).toEqual([
      "SIM-00317",
    ]);
    expect(
      filterUnits(units, { query: "lagos w10" }).map((u) => u.pu_id),
    ).toEqual(["SIM-00724"]);
    expect(filterUnits(units, { query: "nowhere" })).toEqual([]);
    expect(filterUnits(units, {}, 2)).toHaveLength(2);
  });
});

describe("recorder helpers", () => {
  it("maps what a browser reports to a type the API accepts", () => {
    expect(normaliseAudioMime("audio/webm;codecs=opus", "audio/webm")).toBe(
      "audio/webm;codecs=opus",
    );
    expect(normaliseAudioMime("audio/webm; codecs=opus", "audio/webm")).toBe(
      "audio/webm;codecs=opus",
    );
    expect(normaliseAudioMime("audio/mp4", "audio/mp4")).toBe("audio/mp4");
    expect(normaliseAudioMime("", "audio/mp4")).toBe("audio/mp4");
    expect(normaliseAudioMime("audio/mp4;weird=1", "audio/mp4")).toBe(
      "audio/mp4",
    );
    expect(normaliseAudioMime("video/webm", "audio/ogg")).toBeNull();
  });

  it("formats the timer", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(38.7)).toBe("0:38");
    expect(formatClock(120)).toBe("2:00");
  });
});
