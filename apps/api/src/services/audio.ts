import { execFile } from "node:child_process";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  type AudioContainer,
  MAX_RECORDING_SECONDS,
  SHA256_HEX_PATTERN,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";

/** True when the first bytes match the container the payload names (S3.4). */
export function magicBytesMatch(
  bytes: Uint8Array,
  container: AudioContainer,
): boolean {
  if (container === "webm") {
    // EBML header
    return (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    );
  }
  // ISO base media file: a box size, then "ftyp"
  return (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  );
}

/** Length of the first audio stream in seconds, read by ffprobe. */
export type DurationProbe = (
  filePath: string,
  container: AudioContainer,
) => Promise<number>;

export function ffprobeDuration(ffprobePath: string): DurationProbe {
  return (filePath, container) =>
    new Promise((resolve, reject) => {
      // The container was checked by magic bytes; force that demuxer and allow
      // local files only. Browser recordings often carry no duration in the
      // header, so read the packet times.
      const args = [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-f",
        container === "webm" ? "matroska" : "mov",
        "-select_streams",
        "a:0",
        "-show_entries",
        "packet=pts_time,duration_time",
        "-of",
        "csv=p=0",
        filePath,
      ];
      execFile(
        ffprobePath,
        args,
        { timeout: 15_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
        (error, stdout) => {
          if (error) {
            const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
            reject(
              missing
                ? new HttpError(
                    503,
                    "media_check_unavailable",
                    "The server cannot check audio right now.",
                  )
                : new HttpError(
                    400,
                    "invalid_audio",
                    "The audio file could not be read.",
                  ),
            );
            return;
          }
          let end = 0;
          let packets = 0;
          for (const line of stdout.split(/\r?\n/)) {
            const [pts, duration] = line.split(",");
            const start = Number(pts);
            if (!line || !Number.isFinite(start)) continue;
            const length = Number(duration);
            end = Math.max(end, start + (Number.isFinite(length) ? length : 0));
            packets += 1;
          }
          if (packets === 0) {
            reject(
              new HttpError(400, "invalid_audio", "The file holds no audio."),
            );
            return;
          }
          resolve(end);
        },
      );
    });
}

export interface AudioStore {
  /** Writes the bytes under their hash, checks the length, returns the file name. */
  save(
    bytes: Uint8Array,
    sha256: string,
    container: AudioContainer,
  ): Promise<string>;
  /** Absolute folder, for the streaming route. */
  readonly dir: string;
}

/** One second of grace for container padding and encoder delay. */
const DURATION_GRACE_SECONDS = 1;

export function createAudioStore(
  dir: string,
  probe: DurationProbe,
): AudioStore {
  return {
    dir,
    async save(bytes, sha256, container) {
      if (!SHA256_HEX_PATTERN.test(sha256))
        throw new Error("audio store: bad hash");
      await mkdir(dir, { recursive: true });
      // The name comes from the hash alone, so nothing the client sends reaches the path.
      const name = `${sha256}.${container}`;
      const pending = join(dir, `${randomUUID()}.part`);
      await writeFile(pending, bytes, { flag: "wx" });
      try {
        const seconds = await probe(pending, container);
        if (seconds > MAX_RECORDING_SECONDS + DURATION_GRACE_SECONDS) {
          throw new HttpError(
            400,
            "audio_too_long",
            "A recording runs 2 minutes at most.",
          );
        }
        await rename(pending, join(dir, name));
      } catch (error) {
        await rm(pending, { force: true });
        throw error;
      }
      return name;
    },
  };
}
