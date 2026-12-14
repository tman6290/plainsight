import { useSyncExternalStore } from "react";
import {
  DEVICE_KEY_ALGORITHM,
  deviceIdOf,
  signCanonical,
  toBase64Url,
} from "@plainsight/shared";
import { ApiError, enrolDevice } from "./api.js";
import { idbDelete, idbGet, idbPut } from "./idb.js";

// The phone's signing key (S1.4, S7.6). ECDSA P-256, made on the phone with
// extractable: false and stored in IndexedDB as CryptoKey objects. Script can
// sign with the key and cannot read it. The server gets the public half.
//
// The app stores nothing about the observer here: no name, no label.

interface StoredDevice {
  device_id: string;
  privateKey: CryptoKey;
  /** SPKI DER, base64url: what the server stores. */
  public_key: string;
  /** False until the server accepted the enrolment. */
  enrolled: boolean;
  /** What navigator.storage.persist() answered, or null where it is missing. */
  persisted: boolean | null;
}

export interface Device {
  device_id: string;
  persisted: boolean | null;
  sign(canonical: string): Promise<string>;
}

export type DeviceState =
  | { status: "loading" }
  | { status: "none" }
  /** The browser lacks a feature the app needs. */
  | { status: "unsupported"; reason: "insecure" | "crypto" | "storage" }
  | { status: "ready"; device: Device };

const KEY = "device";

let state: DeviceState = { status: "loading" };
const listeners = new Set<() => void>();

function setState(next: DeviceState): void {
  state = next;
  listeners.forEach((listener) => listener());
}

function toDevice(stored: StoredDevice): Device {
  return {
    device_id: stored.device_id,
    persisted: stored.persisted,
    sign: (canonical) => signCanonical(stored.privateKey, canonical),
  };
}

function missingFeature(): "insecure" | "crypto" | "storage" | null {
  if (!globalThis.isSecureContext) return "insecure";
  if (!globalThis.crypto?.subtle) return "crypto";
  if (!("indexedDB" in globalThis)) return "storage";
  return null;
}

let loading: Promise<void> | null = null;

/** Reads the stored device once, at start-up. */
export function loadDevice(): Promise<void> {
  loading ??= (async () => {
    const missing = missingFeature();
    if (missing) {
      setState({ status: "unsupported", reason: missing });
      return;
    }
    try {
      const stored = await idbGet<StoredDevice>("device", KEY);
      setState(
        stored?.enrolled
          ? { status: "ready", device: toDevice(stored) }
          : { status: "none" },
      );
    } catch {
      // Private browsing on some browsers refuses IndexedDB.
      setState({ status: "unsupported", reason: "storage" });
    }
  })();
  return loading;
}

export type EnrolOutcome =
  | { ok: true; persisted: boolean | null }
  /** `invite`: used, expired or wrong. `network`: try again. `browser`: cannot hold a key. */
  | { ok: false; reason: "invite" | "network" | "browser" | "busy" };

/**
 * Makes the key, asks the browser to keep the app's storage, and enrols the
 * public key with the invite. The key is saved before the request leaves, so
 * a lost answer costs no second invite: the next try sends the same key.
 */
export async function enrolWithInvite(code: string): Promise<EnrolOutcome> {
  let stored: StoredDevice | undefined;
  try {
    stored = await idbGet<StoredDevice>("device", KEY);
    if (!stored) {
      const pair = await crypto.subtle.generateKey(
        DEVICE_KEY_ALGORITHM,
        false,
        ["sign"],
      );
      const spki = new Uint8Array(
        await crypto.subtle.exportKey("spki", pair.publicKey),
      );
      stored = {
        device_id: await deviceIdOf(spki),
        privateKey: pair.privateKey,
        public_key: toBase64Url(spki),
        enrolled: false,
        persisted: null,
      };
      await idbPut("device", KEY, stored);
      // Read it back: a browser that cannot store a CryptoKey fails here,
      // before the invite is spent.
      const check = await idbGet<StoredDevice>("device", KEY);
      if (!check || check.privateKey.extractable !== false)
        throw new Error("the key did not survive storage");
    }
  } catch {
    return { ok: false, reason: "browser" };
  }

  let persisted: boolean | null = null;
  try {
    if (navigator.storage?.persist)
      persisted = await navigator.storage.persist();
  } catch {
    persisted = null;
  }

  try {
    await enrolDevice(code, stored.public_key);
  } catch (error) {
    if (error instanceof ApiError && !error.transient) {
      // The invite is spent or wrong. Drop the unused key.
      await idbDelete("device", KEY).catch(() => undefined);
      return { ok: false, reason: "invite" };
    }
    return {
      ok: false,
      reason:
        error instanceof ApiError && error.status === 429 ? "busy" : "network",
    };
  }

  const enrolled: StoredDevice = { ...stored, enrolled: true, persisted };
  try {
    await idbPut("device", KEY, enrolled);
  } catch {
    return { ok: false, reason: "browser" };
  }
  setState({ status: "ready", device: toDevice(enrolled) });
  return { ok: true, persisted };
}

export function getDeviceState(): DeviceState {
  return state;
}

export function useDeviceState(): DeviceState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}

/** "9F3A…D04E": enough to tell two phones apart on the coordinator's list. */
export function shortDeviceId(deviceId: string): string {
  return `${deviceId.slice(0, 4)}…${deviceId.slice(-4)}`.toUpperCase();
}

/** iPhones and iPads: no Background Sync, and Home Screen apps keep separate storage. */
export function isAppleMobile(): boolean {
  const ua = navigator.userAgent;
  return (
    /iPhone|iPad|iPod/.test(ua) ||
    (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}
