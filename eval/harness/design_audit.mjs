// Design and accessibility audit of both apps, against design/DESIGN.md
// sections 6 (layout) and 9 (accessibility), at five widths, plus the
// observer's first load on a throttled 3G profile.
//
// Run by eval/harness/design_audit.py, which starts the production builds,
// mints an invite and passes it here. The browser tools live outside git in
// var/evaltools (playwright-core, Apache-2.0; axe-core, MPL-2.0: kept out of
// the repo on purpose). Install them with:
//
//   npm install --prefix var/evaltools --save-exact playwright-core@1.65.2 axe-core@4.14.1 lighthouse@13.6.0
//
// Input (environment): AUDIT_OBSERVER, AUDIT_DASHBOARD (origins), AUDIT_INVITE,
// AUDIT_USERNAME, AUDIT_PASSWORD, AUDIT_CHROME (path), AUDIT_TOOLS (folder).
// Output: JSON on stdout. Never the password.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const env = process.env;
const require = createRequire(join(env.AUDIT_TOOLS, "package.json"));
const { chromium } = require("playwright-core");
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const WIDTHS = [320, 390, 768, 1280, 1920];
const HEIGHT = { 320: 640, 390: 844, 768: 1024, 1280: 800, 1920: 1080 };
const FOCUS_COLOUR = "rgb(29, 78, 137)"; // --ps-focus, design/tokens.css
const TAB_STOPS = 12;

const browser = await chromium.launch({
  executablePath: env.AUDIT_CHROME,
  headless: true,
  // A fake microphone, so the record button can be tried by keyboard.
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});

/** Waits for a visible element; true when it shows within `ms`. */
async function shows(locator, ms = 5000) {
  return locator
    .first()
    .waitFor({ state: "visible", timeout: ms })
    .then(
      () => true,
      () => false,
    );
}

// DESIGN.md section 9: the record button works with touch, mouse, Enter and
// the space bar. Nothing is sent: the draft stays in this throwaway context.
async function observerKeys(context) {
  const results = [];
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.goto(`${env.AUDIT_OBSERVER}/`, { waitUntil: "networkidle" });
  const record = tab.getByRole("button", { name: /start recording/i });
  let passed = false;
  let detail = "no record button on the report screen";
  if (await record.count()) {
    await record.first().focus();
    await tab.keyboard.press("Enter");
    const stop = tab.getByRole("button", { name: /^stop/i });
    passed = await shows(stop);
    detail = passed
      ? "Enter on the focused button started a recording; Stop appeared"
      : "Enter on the focused button did not start a recording";
    if (passed) {
      await stop.first().focus();
      await tab.keyboard.press("Enter");
    }
  }
  results.push({
    app: "observer",
    check: "9: record button works with Enter",
    passed,
    detail,
  });

  await tab.setViewportSize({ width: 1280, height: 800 });
  await tab.goto(`${env.AUDIT_OBSERVER}/`, { waitUntil: "networkidle" });
  await tab.evaluate(
    () => document.activeElement && document.activeElement.blur(),
  );
  await tab.keyboard.press("Space");
  const stop = tab.getByRole("button", { name: /^stop/i });
  passed = await shows(stop);
  if (passed) {
    await tab.evaluate(
      () => document.activeElement && document.activeElement.blur(),
    );
    await tab.keyboard.press("Space");
  }
  results.push({
    app: "observer",
    check: "6: space bar starts recording from 900 px",
    passed,
    detail: passed
      ? "Space with nothing focused started a recording at 1280 px"
      : "Space with nothing focused did nothing at 1280 px",
  });
  await tab.close();
  return results;
}

// DESIGN.md section 9: review shortcuts fire only when no text field has
// focus. Only R and M are tried: they open dialogs. C and E would record a
// review, so they are left alone.
async function dashboardKeys(context, reportId) {
  if (!reportId) {
    return [
      {
        app: "dashboard",
        check: "9: review shortcuts",
        passed: false,
        detail: "no waiting report to open",
      },
    ];
  }
  const results = [];
  const tab = await context.newPage();
  await tab.setViewportSize({ width: 1280, height: 800 });
  await tab.goto(`${env.AUDIT_DASHBOARD}/review/${reportId}`, {
    waitUntil: "networkidle",
  });
  for (const key of ["r", "m"]) {
    await tab.evaluate(
      () => document.activeElement && document.activeElement.blur(),
    );
    await tab.keyboard.press(key);
    const opened = await shows(tab.locator("dialog[open]"), 3000);
    // Merge needs a category and a severity first; without them the desk
    // answers with a hint in its role="status" region. That counts as firing.
    const hinted =
      !opened && (await shows(tab.locator(".desk__hint .notice"), 500));
    await tab.keyboard.press("Escape");
    const closed = !(await shows(tab.locator("dialog[open]"), 500));
    results.push({
      app: "dashboard",
      check: `9: shortcut ${key.toUpperCase()} answers (dialog, or the status hint), Escape closes a dialog`,
      passed: (opened || hinted) && closed,
      detail: `dialog: ${opened}, status hint: ${hinted}, closed by Escape: ${closed}`,
    });
  }
  const field = tab.locator("textarea, input[type=text], input:not([type])");
  if (await field.count()) {
    await field.first().focus();
    await tab.keyboard.press("r");
    const fired = await shows(tab.locator("dialog[open]"), 800);
    if (fired) await tab.keyboard.press("Escape");
    results.push({
      app: "dashboard",
      check: "9: shortcuts stay quiet while a text field has focus",
      passed: !fired,
      detail: fired
        ? "R opened a dialog while a text field had focus"
        : "R typed into the field and opened nothing",
    });
  } else {
    results.push({
      app: "dashboard",
      check: "9: shortcuts stay quiet while a text field has focus",
      passed: true,
      detail: "no text field outside the dialogs on this page; nothing to try",
    });
  }
  await tab.close();
  return results;
}

/** Measures one page state. Runs in the page. */
function measure(width) {
  const issues = [];
  const doc = document.scrollingElement || document.documentElement;
  if (doc.scrollWidth > doc.clientWidth + 1) {
    issues.push({
      rule: "6: no horizontal scroll",
      detail: `page is ${doc.scrollWidth}px wide in a ${doc.clientWidth}px viewport`,
    });
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      s.visibility !== "hidden" &&
      s.display !== "none"
    );
  };
  // Text inside a report row or card can be report text, or a public corpus
  // sentence on a rehearsal database. Results go into git, so those elements
  // are named by their class only.
  const holdsReportText = (el) =>
    Boolean(
      el.closest(
        "li, tr, article, [class*='row'], [class*='card'], [class*='transcript']",
      ),
    );
  const describe = (el) => {
    const label = el.getAttribute("aria-label");
    const text = (
      label && !holdsReportText(el)
        ? label
        : holdsReportText(el)
          ? "(text withheld)"
          : el.textContent || el.getAttribute("name") || ""
    )
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""} "${text}"`;
  };
  const targets = [
    ...document.querySelectorAll(
      "button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary",
    ),
  ].filter(visible);
  const small = [];
  for (const el of targets) {
    // Inline links inside running text are exempt (WCAG 2.5.8).
    if (
      el.tagName === "A" &&
      el.closest("p, li") &&
      getComputedStyle(el).display === "inline"
    )
      continue;
    let r = el.getBoundingClientRect();
    // A stretched link (::after over its positioned row) is as big as the row.
    const after = getComputedStyle(el, "::after");
    if (after.content !== "none" && after.position === "absolute") {
      let box = el.parentElement;
      while (box && getComputedStyle(box).position === "static")
        box = box.parentElement;
      if (box) r = box.getBoundingClientRect();
    }
    let { width: w, height: h } = r;
    // A checkbox or radio counts with its label.
    if (
      el.tagName === "INPUT" &&
      /checkbox|radio/.test(el.type) &&
      el.labels &&
      el.labels[0]
    ) {
      const l = el.labels[0].getBoundingClientRect();
      w = Math.max(w, l.width);
      h = Math.max(h, l.height);
    }
    if (w < 43.5 || h < 43.5)
      small.push(`${describe(el)} ${Math.round(w)}x${Math.round(h)}`);
  }
  if (small.length) {
    issues.push({
      rule: "6: tap targets 44 px",
      detail:
        // Every finding: the Python side matches each against the design screens.
        small.join("; "),
    });
  }
  const pinned = (el) => {
    for (let up = el; up; up = up.parentElement) {
      const position = getComputedStyle(up).position;
      if (position === "fixed" || position === "sticky") return up;
    }
    return null;
  };
  const clippedAt = (el, x, y) => {
    for (
      let up = el.parentElement;
      up && up !== document.body;
      up = up.parentElement
    ) {
      const o = getComputedStyle(up);
      if (o.overflowX !== "visible" || o.overflowY !== "visible") {
        const r = up.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) return true;
      }
    }
    return x < 0 || y < 0 || x > innerWidth || y > innerHeight;
  };
  const close = [];
  for (let i = 0; i < targets.length; i++) {
    for (let j = i + 1; j < targets.length; j++) {
      const a = targets[i];
      const b = targets[j];
      if (a.contains(b) || b.contains(a)) continue;
      // Content scrolls under a fixed or sticky bar; that is not two targets side by side.
      if (pinned(a) !== pinned(b)) continue;
      // A button drawn inside a text field (show password, clear) is one control.
      const field = (el) => el.matches("input, textarea");
      if (a.parentElement === b.parentElement && field(a) !== field(b))
        continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const dx = Math.max(rb.left - ra.right, ra.left - rb.right);
      const dy = Math.max(rb.top - ra.bottom, ra.top - rb.bottom);
      const gap = Math.max(dx, dy);
      // Side by side or stacked: the gap along the axis that separates them.
      if (gap >= 0 && gap < 7.5 && (dx < 0 || dy < 0))
        close.push(`${describe(a)} / ${describe(b)} ${gap.toFixed(0)}px`);
      else if (gap < 0) {
        // An overlap counts only where both boxes show: a row scrolled out of
        // its list's view sits under the button on paper only.
        const x =
          (Math.max(ra.left, rb.left) + Math.min(ra.right, rb.right)) / 2;
        const y =
          (Math.max(ra.top, rb.top) + Math.min(ra.bottom, rb.bottom)) / 2;
        if (!clippedAt(a, x, y) && !clippedAt(b, x, y))
          close.push(`${describe(a)} / ${describe(b)} overlap`);
      }
    }
  }
  if (close.length) {
    issues.push({
      rule: "6: 8 px between tap targets",
      detail: close.join("; "),
    });
  }
  // Navigation pattern per width (section 6 tables).
  const navs = [
    ...document.querySelectorAll("nav, aside, [role=navigation]"),
  ].filter(visible);
  const sidebar = navs.some((n) => {
    const r = n.getBoundingClientRect();
    return (
      r.left < 2 && r.height > innerHeight * 0.6 && r.width < innerWidth * 0.5
    );
  });
  const bottom = navs.some((n) => {
    const r = n.getBoundingClientRect();
    return Math.abs(r.bottom - innerHeight) < 2 && r.width > innerWidth * 0.9;
  });
  return { issues, sidebar, bottom, width };
}

async function axe(page) {
  // Through the DevTools protocol, so the page keeps its CSP for the audit.
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
    });
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.length,
      help: v.help,
    }));
  });
}

async function focusRing(page) {
  const problems = [];
  await page.evaluate(
    () => document.activeElement && document.activeElement.blur(),
  );
  for (let i = 0; i < TAB_STOPS; i++) {
    await page.keyboard.press("Tab");
    const got = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      // A text field may draw its ring on the wrapper with :focus-within.
      let ringed = el;
      for (let up = el, i = 0; up && i < 3; up = up.parentElement, i++) {
        if (getComputedStyle(up).outlineStyle !== "none") {
          ringed = up;
          break;
        }
      }
      const s = getComputedStyle(ringed);
      return {
        name: `${el.tagName.toLowerCase()}.${typeof el.className === "string" ? el.className.split(" ")[0] : ""}`,
        style: s.outlineStyle,
        width: s.outlineWidth,
        colour: s.outlineColor,
        offset: s.outlineOffset,
      };
    });
    if (!got) break;
    if (
      got.style === "none" ||
      got.width !== "3px" ||
      got.offset !== "2px" ||
      got.colour !== FOCUS_COLOUR
    ) {
      problems.push(
        `${got.name}: ${got.style} ${got.width} ${got.colour} offset ${got.offset}`,
      );
    }
  }
  return problems;
}

async function audit(context, app, page, url, setup) {
  const states = [];
  const tab = await context.newPage();
  for (const width of WIDTHS) {
    await tab.setViewportSize({ width, height: HEIGHT[width] });
    await tab.goto(url, { waitUntil: "networkidle" });
    if (setup) await setup(tab);
    await tab.waitForTimeout(300);
    const m = await tab.evaluate(measure, width);
    const issues = [...m.issues];
    const wide = width >= 900;
    if (app === "observer") {
      if (page !== "join" && page !== "verify") {
        if (wide && !m.sidebar)
          issues.push({
            rule: "6: observer sidebar from 900 px",
            detail: "no left sidebar found",
          });
        if (!wide && !m.bottom)
          issues.push({
            rule: "6: observer bottom navigation under 900 px",
            detail: "no bottom navigation found",
          });
      }
    } else if (page !== "sign-in") {
      if (wide && !m.sidebar)
        issues.push({
          rule: "6: dashboard sidebar from 900 px",
          detail: "no left sidebar found",
        });
      if (!wide) {
        const menu = await tab.$("button[aria-expanded]");
        if (!menu)
          issues.push({
            rule: "6: dashboard menu button under 900 px",
            detail: "no button with aria-expanded found",
          });
      }
    }
    if (width === 390 || width === 1280) {
      const zoomed = await tab.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
        const d = document.scrollingElement || document.documentElement;
        const over =
          d.scrollWidth > d.clientWidth + 1
            ? `${d.scrollWidth}px in ${d.clientWidth}px`
            : null;
        document.documentElement.style.fontSize = "";
        return over;
      });
      if (zoomed)
        issues.push({
          rule: "6: survives 200% text size",
          detail: `horizontal scroll at 200% text: ${zoomed}`,
        });
      const ring = await focusRing(tab);
      if (ring.length)
        issues.push({
          rule: "9: focus ring 3 px blue-700, 2 px offset",
          detail: ring.slice(0, 4).join("; "),
        });
      for (const v of await axe(tab)) {
        issues.push({
          rule: `9: axe ${v.id} (${v.impact})`,
          detail: `${v.help}; ${v.nodes} element(s)`,
        });
      }
    }
    states.push({ app, page, width, issues });
  }
  await tab.close();
  return states;
}

async function firstLoad3g(url) {
  const times = [];
  for (let i = 0; i < 5; i++) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const tab = await context.newPage();
    const cdp = await context.newCDPSession(tab);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    // DevTools "Fast 3G": 562.5 ms latency, 1.44 Mbit/s down, 675 kbit/s up.
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 562.5,
      downloadThroughput: (1.44 * 1024 * 1024) / 8,
      uploadThroughput: (675 * 1024) / 8,
    });
    await tab.setViewportSize({ width: 390, height: 844 });
    await tab.goto(url, { waitUntil: "load" });
    const t = await tab.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const fcp = performance.getEntriesByName("first-contentful-paint")[0];
      return {
        load: nav.loadEventEnd / 1000,
        fcp: fcp ? fcp.startTime / 1000 : null,
      };
    });
    times.push(t);
    await context.close();
  }
  return times;
}

const states = [];
const keys = [];

// Observer: the join screen before enrolment, then enrol through /join#code.
{
  const context = await browser.newContext();
  await context.grantPermissions(["microphone"], {
    origin: env.AUDIT_OBSERVER,
  });
  states.push(
    ...(await audit(context, "observer", "join", `${env.AUDIT_OBSERVER}/join`)),
  );
  const tab = await context.newPage();
  await tab.goto(`${env.AUDIT_OBSERVER}/join#${env.AUDIT_INVITE}`, {
    waitUntil: "networkidle",
  });
  await tab.getByRole("button", { name: /set up this phone/i }).click();
  await tab.waitForTimeout(3000);
  const next = tab.getByRole("button", { name: /continue/i }).first();
  if (await next.count()) await next.click();
  await tab.waitForTimeout(1000);
  const enrolled = await tab.evaluate(() => location.pathname);
  // Choose a polling unit the way an observer does, so "/" shows the report screen.
  await tab.goto(`${env.AUDIT_OBSERVER}/unit`, { waitUntil: "networkidle" });
  await tab.getByLabel(/search by unit code or ward/i).fill("SIM-00129");
  await tab.waitForTimeout(500);
  await tab.getByRole("radio").first().check();
  await tab.getByRole("button", { name: /^use sim-/i }).click();
  await tab.waitForTimeout(1000);
  await tab.close();
  for (const [page, path] of [
    ["new report", "/"],
    ["unit", "/unit"],
    ["my reports", "/reports"],
    ["verify", "/verify"],
  ]) {
    states.push(
      ...(await audit(
        context,
        "observer",
        page,
        `${env.AUDIT_OBSERVER}${path}`,
      )),
    );
  }
  states.push({
    app: "observer",
    page: "_enrolment",
    width: 0,
    issues: [],
    after: enrolled,
  });
  keys.push(...(await observerKeys(context)));
  await context.close();
}

// Dashboard: the sign-in page, then the signed-in pages.
{
  const context = await browser.newContext();
  states.push(
    ...(await audit(
      context,
      "dashboard",
      "sign-in",
      `${env.AUDIT_DASHBOARD}/`,
    )),
  );
  const tab = await context.newPage();
  await tab.goto(`${env.AUDIT_DASHBOARD}/`, { waitUntil: "networkidle" });
  await tab.fill("#username", env.AUDIT_USERNAME);
  await tab.fill("#password", env.AUDIT_PASSWORD);
  await tab.keyboard.press("Enter");
  await tab.waitForTimeout(2000);
  const first = await tab.evaluate(async () => {
    const r = await fetch("/v1/reports?view=all&page_size=1");
    if (!r.ok) return null;
    const body = await r.json();
    return body.reports[0] ? body.reports[0].report_id : null;
  });
  const waiting = await tab.evaluate(async () => {
    const r = await fetch("/v1/reports?view=waiting&page_size=1");
    if (!r.ok) return null;
    const body = await r.json();
    return body.reports[0] ? body.reports[0].report_id : null;
  });
  await tab.close();
  const pages = [
    ["queue", "/"],
    ["invites", "/invites"],
    ["integrity", "/integrity"],
  ];
  if (first) pages.push(["review", `/review/${first}`]);
  for (const [page, path] of pages) {
    states.push(
      ...(await audit(
        context,
        "dashboard",
        page,
        `${env.AUDIT_DASHBOARD}${path}`,
      )),
    );
  }
  keys.push(...(await dashboardKeys(context, waiting)));
  await context.close();
}

const load3g = await firstLoad3g(`${env.AUDIT_OBSERVER}/`);
await browser.close();
process.stdout.write(JSON.stringify({ states, load3g, keys }));
