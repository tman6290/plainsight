// Runs the shipped name masking (apps/api/src/services/masking.ts) over texts.
// Reads a JSON array of strings on stdin, writes a JSON array of
// {text, masked} on stdout. Node 24 strips the types, so no build step.
//
//   node eval/harness/mask_cli.ts < texts.json

import { maskNames } from "../../apps/api/src/services/masking.ts";

const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
const texts = JSON.parse(Buffer.concat(chunks).toString("utf8")) as string[];
process.stdout.write(JSON.stringify(texts.map((text) => maskNames(text))));
