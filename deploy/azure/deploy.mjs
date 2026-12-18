#!/usr/bin/env node
// Plain Sight: put the demo on the hackathon's Azure, from Tofa's laptop.
// deploy/azure/README.md explains each step. Node 24, Azure CLI, Git and
// OpenSSH (built into Windows 11). Runs the same in PowerShell and bash.
//
//   npm run azure -- check              what the subscription allows; creates nothing
//   npm run azure -- create             network, two public addresses, the machine
//   npm run azure -- ship               copy the code and start the install on the machine
//   npm run azure -- follow             watch the install again after a dropped connection
//   npm run azure -- status             HTTPS health and headers of both apps
//   npm run azure -- password           print the demo admin's password
//   npm run azure -- ssh-open           let this laptop's current address reach SSH
//   npm run azure -- ssh-close          close SSH again
//
// Options: --size Standard_D4s_v5  --ref HEAD  --email you@example.org
//          --ssh-from 102.89.0.0/16  --dry-run
// Every resource lands in Team Farinu's resource group and carries the tag
// project=plainsight. Nothing is deleted by this script except the SSH rule.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");

export const DEFAULTS = Object.freeze({
  group: "rg-ai4elections-team-Farinu",
  location: "southafricanorth",
  // Not burstable: the CPU speech models would spend a B-series machine's
  // credits and then crawl during judging.
  size: "Standard_D4s_v5",
  observerLabel: "plainsight-observer",
  dashboardLabel: "plainsight-dashboard",
  adminUser: "plainsight",
  ref: "HEAD",
});

const NAMES = Object.freeze({
  vnet: "plainsight-vnet",
  subnet: "default",
  nsg: "plainsight-nsg",
  observerIp: "plainsight-observer-ip",
  dashboardIp: "plainsight-dashboard-ip",
  nic: "plainsight-nic",
  dashboardIpConfig: "dashboard",
  vm: "plainsight-vm",
  sshRule: "allow-ssh-from-owner",
});
const TAGS = ["project=plainsight", "team=Farinu", "data=synthetic-only"];
const KEY = join(homedir(), ".ssh", "plainsight_azure");
const STATUS_FILE = "/var/lib/plainsight/bootstrap.status";
const LOG_FILE = "/var/log/plainsight-bootstrap.log";

export function parseArgs(argv) {
  const opts = {
    ...DEFAULTS,
    dryRun: false,
    command: "",
    email: "",
    sshFrom: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined || v.startsWith("--"))
        throw new Error(`${a} needs a value.`);
      return v;
    };
    if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--size") opts.size = value();
    else if (a === "--ref") opts.ref = value();
    else if (a === "--group") opts.group = value();
    else if (a === "--location") opts.location = value();
    else if (a === "--observer-label") opts.observerLabel = value();
    else if (a === "--dashboard-label") opts.dashboardLabel = value();
    else if (a === "--email") opts.email = value();
    else if (a === "--ssh-from") opts.sshFrom = value();
    else if (!a.startsWith("--") && opts.command === "") opts.command = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  // Each value reaches a command line: allow plain names only.
  const plain = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
  for (const k of ["size", "group", "location", "ref"]) {
    if (!plain.test(opts[k]))
      throw new Error(`--${k} has characters it may not hold.`);
  }
  const label = /^[a-z][a-z0-9-]{1,61}[a-z0-9]$/;
  for (const k of ["observerLabel", "dashboardLabel"]) {
    if (!label.test(opts[k])) {
      throw new Error(
        `${k}: lower-case letters, digits and hyphens, 3 to 63 characters, starting with a letter.`,
      );
    }
  }
  if (opts.observerLabel === opts.dashboardLabel)
    throw new Error("The two labels must differ.");
  if (
    opts.email !== "" &&
    !/^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(
      opts.email,
    )
  ) {
    throw new Error("--email is not an email address.");
  }
  if (opts.sshFrom !== "" && !isRange(opts.sshFrom)) {
    throw new Error(
      "--ssh-from takes one IPv4 range from /16 to /32, such as 102.89.0.0/16.",
    );
  }
  return opts;
}

function isRange(v) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(v);
  if (!m) return false;
  const octets = m.slice(1, 5).map(Number);
  const prefix = Number(m[5]);
  return octets.every((n) => n <= 255) && prefix >= 16 && prefix <= 32;
}

export const hostName = (label, location) =>
  `${label}.${location}.cloudapp.azure.com`;

/** cmd.exe needs quotes around anything but plain characters. */
export function quoteForCmd(arg) {
  if (/^[A-Za-z0-9_\-./:@=,\\]+$/.test(arg)) return arg;
  if (/["%]/.test(arg))
    throw new Error(`Refusing an argument with " or %: ${arg}`);
  return `"${arg}"`;
}

let DRY = false;

function run(cmd, args, { capture = true, allowFail = false, input } = {}) {
  const shown = [cmd, ...args].join(" ");
  if (DRY) {
    console.log(`[dry run] ${shown}`);
    return { status: 0, stdout: "{}", stderr: "" };
  }
  // az is a .cmd file on Windows, which Node starts only through the shell.
  const viaShell = process.platform === "win32" && cmd === "az";
  const res = spawnSync(cmd, viaShell ? args.map(quoteForCmd) : args, {
    shell: viaShell,
    encoding: "utf8",
    stdio: capture ? ["pipe", "pipe", "pipe"] : "inherit",
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error)
    throw new Error(`Could not start ${cmd}: ${res.error.message}`);
  if (res.status !== 0 && !allowFail) {
    throw new Error(
      `${shown}\nfailed (${res.status}):\n${(res.stderr || "").trim()}`,
    );
  }
  return res;
}

const az = (args, o) => run("az", [...args, "--only-show-errors"], o);
function azJson(args, o) {
  const res = az([...args, "--output", "json"], o);
  if (res.status !== 0) return null;
  try {
    return JSON.parse(res.stdout || "null");
  } catch {
    return null;
  }
}
const asList = (v) => (Array.isArray(v) ? v : []);
const exists = (args) =>
  !DRY && az([...args, "--output", "none"], { allowFail: true }).status === 0;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function myAddress() {
  if (DRY) return "203.0.113.7";
  const res = await fetch("https://api.ipify.org", {
    signal: AbortSignal.timeout(10_000),
  });
  const ip = (await res.text()).trim();
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip))
    throw new Error("Could not learn this laptop's public IPv4 address.");
  return ip;
}

/** This laptop's address, or the range given with --ssh-from. A mobile network can show two addresses. */
async function sshSource(o) {
  return o.sshFrom !== "" ? o.sshFrom : `${await myAddress()}/32`;
}

function step(text) {
  console.log(`\n== ${text}`);
}

async function check(o) {
  step("Azure CLI and sign-in");
  const account = azJson(["account", "show"]);
  if (!account) throw new Error("Not signed in. Run: az login");
  console.log(`Subscription: ${account.name} (${account.id})`);
  console.log(
    `Directory:    ${account.tenantDefaultDomain ?? account.tenantId}`,
  );
  console.log(`Signed in as: ${account.user?.name}`);

  step(`Resource group ${o.group}`);
  const group = azJson(["group", "show", "--name", o.group], {
    allowFail: true,
  });
  if (!group && !DRY) {
    throw new Error(
      `Cannot see ${o.group}. Switch subscription with az account set, or ask Labs.`,
    );
  }
  if (group?.location && group.location !== o.location) {
    console.log(
      `Note: the group is in ${group.location}; --location says ${o.location}.`,
    );
  } else console.log(`Region: ${group?.location ?? o.location}`);
  const inGroup = asList(
    azJson(["resource", "list", "--resource-group", o.group], {
      allowFail: true,
    }),
  );
  console.log(`Resources in it now: ${inGroup.length}`);
  for (const r of inGroup) console.log(`  ${r.type}  ${r.name}`);

  // The next three read at subscription level, which a role on the resource
  // group alone may not see. Each says so and the check goes on.
  step("Resource providers this plan needs");
  for (const ns of ["Microsoft.Compute", "Microsoft.Network"]) {
    const p = azJson(["provider", "show", "--namespace", ns], {
      allowFail: true,
    });
    console.log(
      `${ns}: ${p?.registrationState ?? "not visible with this role"}`,
    );
  }

  step(`Machine size ${o.size} in ${o.location}`);
  const skuAnswer = azJson(
    [
      "vm",
      "list-skus",
      "--location",
      o.location,
      "--size",
      o.size,
      "--resource-type",
      "virtualMachines",
      "--all",
    ],
    { allowFail: true },
  );
  const sku = asList(skuAnswer).find((s) => s.name === o.size);
  if (skuAnswer === null || DRY) {
    console.log(
      "Not visible with this role. `create` says if the size is refused.",
    );
  } else if (!sku) {
    console.log(
      `${o.size} is not offered in ${o.location}. Try --size Standard_D4as_v5 or Standard_B4ms.`,
    );
  } else if ((sku.restrictions ?? []).length > 0) {
    console.log(
      `${o.size} is restricted here: ${JSON.stringify(sku.restrictions)}`,
    );
  } else {
    const caps = Object.fromEntries(
      (sku.capabilities ?? []).map((c) => [c.name, c.value]),
    );
    console.log(
      `${o.size}: offered, ${caps.vCPUs} vCPUs, ${caps.MemoryGB} GB.`,
    );
  }

  step("vCPU quota in the region");
  const usage = azJson(["vm", "list-usage", "--location", o.location], {
    allowFail: true,
  });
  if (usage === null || DRY) {
    console.log(
      "Not visible with this role. `create` says if the quota is short.",
    );
  }
  for (const u of asList(usage)) {
    const n = u.name?.value ?? "";
    if (n === "cores" || /standardDSv5|standardDASv5|standardBS/i.test(n)) {
      console.log(`${u.name.localizedValue}: ${u.currentValue} of ${u.limit}`);
    }
  }

  step("Public names");
  console.log(`Observer app: https://${hostName(o.observerLabel, o.location)}`);
  console.log(
    `Dashboard:    https://${hostName(o.dashboardLabel, o.location)}`,
  );
  console.log("\nNothing was created.");
}

/** Creates the inbound rule, or points an existing one at the new source. */
function upsertRule(o, name, priority, port, source) {
  const g = [
    "--resource-group",
    o.group,
    "--nsg-name",
    NAMES.nsg,
    "--name",
    name,
  ];
  const verb = exists(["network", "nsg", "rule", "show", ...g])
    ? "update"
    : "create";
  az([
    "network",
    "nsg",
    "rule",
    verb,
    ...g,
    "--priority",
    String(priority),
    "--direction",
    "Inbound",
    "--access",
    "Allow",
    "--protocol",
    "Tcp",
    "--source-address-prefixes",
    source,
    "--destination-port-ranges",
    String(port),
  ]);
}

async function create(o) {
  await check(o);
  const tags = ["--tags", ...TAGS];
  const g = ["--resource-group", o.group];
  const l = ["--location", o.location];

  step("SSH key for this machine only");
  if (!existsSync(`${KEY}.pub`)) {
    if (!DRY) mkdirSync(dirname(KEY), { recursive: true });
    run(
      "ssh-keygen",
      ["-t", "ed25519", "-N", "", "-C", "plainsight-azure", "-f", KEY],
      { capture: false },
    );
  } else console.log(`Using ${KEY}.pub`);

  step("Network");
  if (!exists(["network", "vnet", "show", ...g, "--name", NAMES.vnet])) {
    az([
      "network",
      "vnet",
      "create",
      ...g,
      ...l,
      "--name",
      NAMES.vnet,
      "--address-prefixes",
      "10.60.0.0/24",
      "--subnet-name",
      NAMES.subnet,
      "--subnet-prefixes",
      "10.60.0.0/24",
      ...tags,
    ]);
  }
  if (!exists(["network", "nsg", "show", ...g, "--name", NAMES.nsg])) {
    az(["network", "nsg", "create", ...g, ...l, "--name", NAMES.nsg, ...tags]);
  }
  upsertRule(o, "allow-https", 100, 443, "Internet");
  // Port 80 serves the certificate check and the redirect to HTTPS, nothing else.
  upsertRule(o, "allow-http", 110, 80, "Internet");
  upsertRule(o, NAMES.sshRule, 120, 22, await sshSource(o));

  step("Two public addresses, one name each");
  for (const [ip, label] of [
    [NAMES.observerIp, o.observerLabel],
    [NAMES.dashboardIp, o.dashboardLabel],
  ]) {
    if (!exists(["network", "public-ip", "show", ...g, "--name", ip])) {
      az([
        "network",
        "public-ip",
        "create",
        ...g,
        ...l,
        "--name",
        ip,
        "--sku",
        "Standard",
        "--allocation-method",
        "Static",
        "--version",
        "IPv4",
        "--dns-name",
        label,
        ...tags,
      ]);
    }
  }

  step("Network card with both addresses");
  if (!exists(["network", "nic", "show", ...g, "--name", NAMES.nic])) {
    az([
      "network",
      "nic",
      "create",
      ...g,
      ...l,
      "--name",
      NAMES.nic,
      "--vnet-name",
      NAMES.vnet,
      "--subnet",
      NAMES.subnet,
      "--network-security-group",
      NAMES.nsg,
      "--public-ip-address",
      NAMES.observerIp,
      ...tags,
    ]);
  }
  // A check of its own, so a run cut off between the two steps finishes this one.
  if (
    !exists([
      "network",
      "nic",
      "ip-config",
      "show",
      ...g,
      "--nic-name",
      NAMES.nic,
      "--name",
      NAMES.dashboardIpConfig,
    ])
  ) {
    az([
      "network",
      "nic",
      "ip-config",
      "create",
      ...g,
      "--nic-name",
      NAMES.nic,
      "--name",
      NAMES.dashboardIpConfig,
      "--vnet-name",
      NAMES.vnet,
      "--subnet",
      NAMES.subnet,
      "--public-ip-address",
      NAMES.dashboardIp,
    ]);
  }

  step(`The machine (${o.size}, Ubuntu 24.04, 64 GB disk)`);
  if (!exists(["vm", "show", ...g, "--name", NAMES.vm])) {
    az(
      [
        "vm",
        "create",
        ...g,
        ...l,
        "--name",
        NAMES.vm,
        "--nics",
        NAMES.nic,
        "--image",
        "Canonical:ubuntu-24_04-lts:server:latest",
        "--size",
        o.size,
        "--admin-username",
        o.adminUser,
        "--ssh-key-values",
        `${KEY}.pub`,
        "--authentication-type",
        "ssh",
        "--os-disk-size-gb",
        "64",
        "--storage-sku",
        "StandardSSD_LRS",
        "--custom-data",
        join(HERE, "cloud-init.yaml"),
        ...tags,
      ],
      { capture: false },
    );
  } else console.log(`${NAMES.vm} already exists.`);

  console.log("\nCreated. Next: npm run azure -- ship --email <your email>");
}

function sshArgs() {
  return [
    "-i",
    KEY,
    "-o",
    "StrictHostKeyChecking=accept-new",
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "ServerAliveCountMax=10",
    "-o",
    "ConnectTimeout=20",
  ];
}

/** scp and ssh, tried three times: a new firewall rule or a busy line can refuse the first. */
async function retried(cmd, args) {
  for (let attempt = 1; ; attempt++) {
    const res = run(cmd, args, { capture: false, allowFail: true });
    if (res.status === 0) return;
    if (attempt === 3) {
      throw new Error(
        `${cmd} failed three times. If your address changed, run npm run azure -- ssh-open, or pass --ssh-from.`,
      );
    }
    console.log(`${cmd} failed; trying again in 15 seconds.`);
    await pause(15_000);
  }
}

async function sshOpen(o) {
  step("SSH from this laptop's address only");
  const source = await sshSource(o);
  upsertRule(o, NAMES.sshRule, 120, 22, source);
  console.log(
    `SSH open to ${source}. Close it with: npm run azure -- ssh-close`,
  );
  // A rule change takes some seconds to reach the machine.
  if (!DRY) await pause(15_000);
}

async function sshClose(o) {
  step("Closing SSH");
  az(
    [
      "network",
      "nsg",
      "rule",
      "delete",
      "--resource-group",
      o.group,
      "--nsg-name",
      NAMES.nsg,
      "--name",
      NAMES.sshRule,
    ],
    { allowFail: true },
  );
  console.log(
    "Port 22 now refuses everyone. Reopen with: npm run azure -- ssh-open",
  );
}

/**
 * Shows the install's log until it ends. The install runs under systemd on
 * the machine, so a dropped connection stops only this view of it.
 */
async function follow(o, { open = true } = {}) {
  const target = `${o.adminUser}@${hostName(o.observerLabel, o.location)}`;
  if (open) await sshOpen(o);
  step("The install on the machine (a dropped connection leaves it running)");
  const watch = [
    `sudo touch ${LOG_FILE}`,
    `sudo tail -n +1 -f ${LOG_FILE} & TAIL=$!`,
    `while ! sudo test -s ${STATUS_FILE}; do sleep 5; done`,
    "sleep 2; kill $TAIL",
    `test "$(sudo cat ${STATUS_FILE})" = ok`,
  ].join("; ");
  const res = run("ssh", [...sshArgs(), target, watch], {
    capture: false,
    allowFail: true,
  });
  if (res.status !== 0 && !DRY) {
    throw new Error(
      `The install did not finish cleanly, or the connection dropped. Watch it again: npm run azure -- follow. Its log on the machine: ${LOG_FILE}`,
    );
  }
}

async function ship(o) {
  const obs = hostName(o.observerLabel, o.location);
  const dash = hostName(o.dashboardLabel, o.location);
  const target = `${o.adminUser}@${obs}`;

  step(`Code archive of ${o.ref}`);
  const status = run("git", [
    "-C",
    ROOT,
    "status",
    "--porcelain",
    "--untracked-files=no",
  ]);
  if (!DRY && status.stdout.trim() !== "" && o.ref === "HEAD") {
    console.log(
      "Note: uncommitted changes stay behind. The archive holds the last commit only.",
    );
  }
  const commit = run("git", [
    "-C",
    ROOT,
    "rev-parse",
    "--short",
    o.ref,
  ]).stdout.trim();
  const dir = DRY ? tmpdir() : mkdtempSync(join(tmpdir(), "plainsight-ship-"));
  const archive = join(dir, "plainsight.tar.gz");
  const bootstrap = join(dir, "bootstrap.sh");
  try {
    // The video, the evaluation results and the design images stay out: the
    // machine needs none of them.
    run("git", [
      "-C",
      ROOT,
      "archive",
      "--format=tar.gz",
      "-o",
      archive,
      o.ref,
      "--",
      ".",
      ":(exclude)docs/demo",
      ":(exclude)eval/results",
      ":(exclude)design/screens/png",
    ]);
    // The bootstrap script of the same commit, not of the working tree.
    const script = run("git", [
      "-C",
      ROOT,
      "show",
      `${o.ref}:deploy/azure/bootstrap.sh`,
    ]);
    if (!DRY) writeFileSync(bootstrap, script.stdout.replace(/\r\n/g, "\n"));
    console.log(`Commit ${commit}.`);

    await sshOpen(o);
    step(`Copying to ${obs}`);
    await retried("scp", [...sshArgs(), archive, bootstrap, `${target}:/tmp/`]);

    step("Starting the install (the first takes 15 to 30 minutes)");
    const email = o.email === "" ? "-" : o.email;
    await retried("ssh", [
      ...sshArgs(),
      target,
      [
        `sudo rm -f ${STATUS_FILE}`,
        "sudo systemctl reset-failed plainsight-bootstrap 2>/dev/null || true",
        `sudo systemd-run --unit plainsight-bootstrap --collect bash /tmp/bootstrap.sh /tmp/plainsight.tar.gz ${obs} ${dash} ${email}`,
      ].join("; "),
    ]);
    await follow(o, { open: false });
  } finally {
    if (!DRY) rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\nDeployed ${commit}.`);
  console.log(`Observer app: https://${obs}`);
  console.log(`Dashboard:    https://${dash}`);
  console.log("Demo admin password: npm run azure -- password");
  console.log("Close SSH when done: npm run azure -- ssh-close");
}

async function password(o) {
  const obs = hostName(o.observerLabel, o.location);
  await sshOpen(o);
  await retried("ssh", [
    ...sshArgs(),
    `${o.adminUser}@${obs}`,
    "sudo grep '^DEMO_ADMIN_PASSWORD=' /etc/plainsight/plainsight.env",
  ]);
}

const EXPECTED_HEADERS = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "referrer-policy",
  "permissions-policy",
  "cross-origin-opener-policy",
];

async function status(o) {
  let failed = false;
  for (const [name, label] of [
    ["Observer app", o.observerLabel],
    ["Dashboard", o.dashboardLabel],
  ]) {
    const base = `https://${hostName(label, o.location)}`;
    step(`${name}: ${base}`);
    if (DRY) continue;
    try {
      const health = await fetch(`${base}/v1/health`, {
        signal: AbortSignal.timeout(15_000),
      });
      console.log(`GET /v1/health -> ${health.status} ${await health.text()}`);
      const page = await fetch(base, { signal: AbortSignal.timeout(15_000) });
      console.log(`GET / -> ${page.status}`);
      for (const h of EXPECTED_HEADERS) {
        const v = page.headers.get(h);
        if (!v) failed = true;
        console.log(`  ${v ? "ok     " : "MISSING"} ${h}`);
      }
      if (page.headers.get("server")) {
        failed = true;
        console.log(`  LEAKS   server: ${page.headers.get("server")}`);
      }
      if (!health.ok || !page.ok) failed = true;
    } catch (e) {
      failed = true;
      console.log(`No answer: ${e.message}`);
    }
  }
  if (!DRY) {
    const vm = azJson(
      [
        "vm",
        "get-instance-view",
        "--resource-group",
        o.group,
        "--name",
        NAMES.vm,
      ],
      { allowFail: true },
    );
    const power = vm?.instanceView?.statuses?.find((s) =>
      s.code?.startsWith("PowerState/"),
    )?.displayStatus;
    console.log(`\nMachine: ${power ?? "unknown"}`);
  }
  if (failed) process.exitCode = 1;
}

const COMMANDS = {
  check,
  create,
  ship,
  follow,
  status,
  password,
  "ssh-open": sshOpen,
  "ssh-close": sshClose,
};

async function main() {
  const o = parseArgs(process.argv.slice(2));
  DRY = o.dryRun;
  const fn = COMMANDS[o.command];
  if (!fn) {
    console.log(
      `Usage: npm run azure -- <${Object.keys(COMMANDS).join("|")}> [--size S] [--ref R] [--email E] [--ssh-from CIDR] [--dry-run]`,
    );
    process.exitCode = o.command ? 1 : 0;
    return;
  }
  await fn(o);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((e) => {
    console.error(`\n${e.message}`);
    process.exit(1);
  });
}
