// About-view test for Group Anchor (dev only, no dependencies). Runs about.js
// and popup.js in a Node vm with a stubbed chrome object and a tiny fake DOM,
// and checks the About facts against the repo's own files: the version and
// tagline from manifest.json, the license from LICENSE, Created from the first
// commit, the support address, the privacy text against the code, and that
// the store zip (scripts/package.js) ships every file the popup loads.
//
// Run with: npm run test:about
import fs from "fs";
import path from "path";
import vm from "vm";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => fs.readFileSync(path.join(ROOT, name), "utf8");
const MANIFEST = JSON.parse(read("manifest.json"));
const LICENSE = read("LICENSE");
const EXT_URL = "chrome-extension://test-id/";

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${!ok && detail ? "  " + detail : ""}`);
}

// about.js the way the popup loads it: a plain script defining a global.
function loadAbout() {
  const context = { module: { exports: {} } };
  vm.createContext(context);
  vm.runInContext(read("about.js"), context, { filename: "about.js" });
  return context.module.exports;
}
const About = loadAbout();

// A stub chrome whose runtime serves the real manifest, and a fetch that maps
// chrome-extension://test-id/<file> onto the repo's files.
function makeEnv({ fetchFails = false, uad = null, platform = { os: "linux", arch: "x86-64" } } = {}) {
  const fetched = [];
  const tabsCreated = [];
  const chrome = {
    runtime: {
      getManifest: () => JSON.parse(JSON.stringify(MANIFEST)),
      getURL: (p) => EXT_URL + p,
      getPlatformInfo: async () => {
        if (!platform) throw new Error("no platform info");
        return platform;
      },
    },
    windows: { getCurrent: async () => ({ id: 1 }) },
    storage: {
      sync: { get: async (defaults) => defaults, set() {} },
      session: { get: async () => ({}), set() {}, remove() {} },
    },
    tabs: { create: async (props) => tabsCreated.push(props) },
  };
  const fetch = async (url) => {
    fetched.push(url);
    if (fetchFails) throw new Error("fetch failed");
    if (!url.startsWith(EXT_URL)) throw new Error(`unexpected fetch ${url}`);
    const file = path.join(ROOT, url.slice(EXT_URL.length));
    return { ok: true, text: async () => fs.readFileSync(file, "utf8") };
  };
  const navigator = { userAgentData: uad };
  return { chrome, fetch, navigator, fetched, tabsCreated };
}

const CHROME_UAD = {
  brands: [
    { brand: "Not)A;Brand", version: "8" },
    { brand: "Chromium", version: "158" },
    { brand: "Google Chrome", version: "158" },
  ],
  getHighEntropyValues: async () => ({
    fullVersionList: [
      { brand: "Not)A;Brand", version: "8.0.0.0" },
      { brand: "Chromium", version: "158.0.8127.107" },
      { brand: "Google Chrome", version: "158.0.8127.107" },
    ],
  }),
};

// --- Facts from the repo's own files ---------------------------------------

{
  const env = makeEnv({ uad: CHROME_UAD });
  const info = await About.load(env);
  check("version is manifest.json's version", info.version === MANIFEST.version && /^\d+\.\d+\.\d+$/.test(info.version), info.version);
  check("name and tagline come from the manifest", info.name === MANIFEST.name && info.tagline === MANIFEST.description, info.tagline);
  check("license is read from the packaged LICENSE file", env.fetched.length === 1 && env.fetched[0] === EXT_URL + "LICENSE", env.fetched.join(","));
  check("license summary from LICENSE", info.license === "MIT License, © 2026 Nine Point Labs", info.license);
  check(
    "license text is LICENSE, one line per paragraph",
    info.licenseText === About.licenseBody(LICENSE) &&
      info.licenseText.startsWith("MIT License\n\nCopyright (c) 2026 Nine Point Labs\n\nPermission is hereby granted") &&
      info.licenseText.includes('THE SOFTWARE IS PROVIDED "AS IS"') &&
      !info.licenseText.includes("a copy\nof"),
    JSON.stringify(info.licenseText.slice(0, 80))
  );
  // Every word of LICENSE survives the reflow.
  check("license text drops no words", info.licenseText.split(/\s+/).join(" ") === LICENSE.trim().split(/\s+/).join(" "));
  check("made by Nine Point Labs", info.organization === "Nine Point Labs");
  check("support address", info.supportEmail === "help@ninepointlabs.com" && About.SUPPORT_EMAIL === "help@ninepointlabs.com");
  const first = execFileSync("git", ["log", "--reverse", "--format=%ad", "--date=format:%B %Y"], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C" },
  }).split("\n")[0];
  check("created matches the first commit", info.created === first && first === "October 2026", `${info.created} vs ${first}`);

  check(
    "built with names MV3 and the browser",
    info.builtWith === "Manifest V3, plain JavaScript; running in Google Chrome 158.0.8127.107 (Chromium 158.0.8127.107)",
    info.builtWith
  );
  const details = `Group Anchor ${MANIFEST.version}\n${info.builtWith}\nlinux x86-64`;
  check("version details: app, built with, platform", info.details === details, JSON.stringify(info.details));
  check(
    "mailto: subject is name + version, body only a signature",
    info.mailto.startsWith(`mailto:help@ninepointlabs.com?subject=Group%20Anchor%20${MANIFEST.version}&body=`) &&
      decodeURIComponent(info.mailto.split("&body=")[1]) === "\n\n--\n" + details,
    info.mailto
  );
}

// --- Helpers and fallbacks --------------------------------------------------

check("manifestVersion rejects junk", About.manifestVersion({ version: "1.0 <b>" }) === "" && About.manifestVersion(null) === "");
check(
  "browserName prefers a vendor brand, skips GREASE",
  About.browserName([{ brand: "Not_A Brand", version: "24" }, { brand: "Chromium", version: "154" }, { brand: "Brave", version: "154" }]) === "Brave 154" &&
    About.browserName([{ brand: "Chromium", version: "154" }, { brand: "Not/A)Brand", version: "8" }]) === "Chromium 154" &&
    About.browserName(undefined) === ""
);
{
  const env = makeEnv({ fetchFails: true, uad: null, platform: null });
  let info = null;
  let err = null;
  try {
    info = await About.load(env);
  } catch (e) {
    err = e;
  }
  check(
    "missing LICENSE, userAgentData and platform info → plain fallbacks, nothing thrown",
    !err &&
      info.license === "MIT License" &&
      info.licenseText === "MIT License" &&
      info.builtWith === "Manifest V3, plain JavaScript" &&
      info.details.endsWith("\nunknown platform"),
    err ? err.message : JSON.stringify(info)
  );
}
{
  const uad = { brands: CHROME_UAD.brands, getHighEntropyValues: async () => { throw new Error("blocked"); } };
  const info = await About.load(makeEnv({ uad }));
  check("high-entropy values refused → major versions from brands", info.builtWith.endsWith("running in Google Chrome 158 (Chromium 158)"), info.builtWith);
}

// --- Privacy text against the code ------------------------------------------

const SHIPPED_JS = ["background.js", "popup.js", "about.js"];
const codeLines = (text) => text.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));
check(
  "permissions are exactly tabs, tabGroups, storage (no host permissions)",
  JSON.stringify([...MANIFEST.permissions].sort()) === JSON.stringify(["storage", "tabGroups", "tabs"]) &&
    !MANIFEST.host_permissions &&
    !MANIFEST.optional_permissions,
  JSON.stringify(MANIFEST.permissions)
);
{
  const urls = [];
  const fetches = [];
  for (const f of SHIPPED_JS) {
    for (const line of codeLines(read(f))) {
      for (const m of line.matchAll(/\b(?:https?|wss?):\/\/[^\s"'`]*/g)) urls.push(`${f}: ${m[0]}`);
      if (/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/.test(line)) fetches.push(`${f}: ${line.trim()}`);
    }
  }
  check("no http(s)/ws URLs in shipped code", urls.length === 0, urls.join(" | "));
  // The only network-capable call is about.js reading the packaged LICENSE
  // (popup.js just hands the global fetch to it).
  const allowed = [
    'about.js: var res = await env.fetch(chrome.runtime.getURL("LICENSE"));',
    "popup.js: aboutInfo = await GroupAnchorAbout.load({ chrome, fetch: (url) => fetch(url), navigator });",
  ];
  check("the only fetch reads the packaged LICENSE", JSON.stringify(fetches.sort()) === JSON.stringify(allowed.sort()), fetches.join(" | "));
}
{
  // Every storage write in shipped code: the on/off switch (sync) and the
  // per-window pause (session). The About view stores nothing.
  const writes = [];
  for (const f of SHIPPED_JS) {
    for (const m of read(f).matchAll(/storage\.(\w+)\.(set|remove|clear)\(([^)]*)\)/g)) writes.push(`${f}: ${m[1]}.${m[2]}(${m[3]})`);
  }
  check(
    "settings stored: enabled in sync, paused:<window> in session, nothing from About",
    JSON.stringify(writes) ===
      JSON.stringify([
        "background.js: session.remove(pausedKey(windowId)",
        "popup.js: sync.set({ enabled: enabledInput.checked })",
        "popup.js: session.set({ [pausedKey]: true })",
        "popup.js: session.remove(pausedKey)",
      ]),
    writes.join(" | ")
  );
  check(
    "privacy text says what PRIVACY.md says",
    /No network requests, no telemetry, no Nine Point Labs servers/.test(About.PRIVACY) &&
      /never\s+reads page content or keeps tab URLs or titles/.test(About.PRIVACY) &&
      /two settings/.test(About.PRIVACY) &&
      /No network requests\. The extension never contacts any server\./.test(read("PRIVACY.md")) &&
      /two settings are saved/i.test(read("PRIVACY.md")) &&
      /doesn't keep\s+or send tab URLs or titles/.test(read("PRIVACY.md")),
    About.PRIVACY
  );
  check("PRIVACY.md contact lists the support address", /## Contact[\s\S]*help@ninepointlabs\.com/.test(read("PRIVACY.md")));
}

// --- The store zip ships everything the popup loads -------------------------

{
  const files = [...read("scripts/package.js").match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const html = read("popup.html");
  const refs = [...html.matchAll(/\b(?:src|href)="([^":]+)"/g)].map((m) => m[1]);
  const missing = [...refs, "LICENSE", "manifest.json", MANIFEST.background.service_worker, MANIFEST.action.default_popup]
    .filter((f) => !files.includes(f));
  const absent = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  check("store zip includes LICENSE, about.js and every popup file", missing.length === 0 && absent.length === 0, `missing ${missing} absent ${absent}`);
}

// --- popup.js wiring, with a fake DOM ---------------------------------------

function fakeElement(id) {
  const listeners = {};
  const attrs = {};
  return {
    id,
    hidden: false,
    textContent: "",
    checked: false,
    disabled: false,
    classList: { toggle() {} },
    addEventListener: (type, fn) => ((listeners[type] ||= []).push(fn)),
    setAttribute: (k, v) => (attrs[k] = v),
    getAttribute: (k) => attrs[k],
    focus() {},
    scrollIntoView() {},
    async fire(type, event = {}) {
      for (const fn of listeners[type] || []) await fn(event);
    },
  };
}

async function runPopup() {
  const env = makeEnv({ uad: CHROME_UAD });
  const elements = {};
  const html = read("popup.html");
  for (const m of html.matchAll(/\bid="([^"]+)"/g)) elements[m[1]] = fakeElement(m[1]);
  // As in the markup: About starts hidden, the license reader too.
  elements["about-view"].hidden = true;
  elements["about-license-text"].hidden = true;
  const docListeners = {};
  const clipboard = [];
  const document = {
    getElementById: (id) => elements[id] || null,
    addEventListener: (type, fn) => ((docListeners[type] ||= []).push(fn)),
  };
  const context = {
    chrome: env.chrome,
    fetch: env.fetch,
    navigator: { ...env.navigator, clipboard: { writeText: async (t) => clipboard.push(t) } },
    document,
    setTimeout: () => 0,
    clearTimeout() {},
    module: undefined,
  };
  vm.createContext(context);
  vm.runInContext(read("about.js"), context, { filename: "about.js" });
  vm.runInContext(read("popup.js"), context, { filename: "popup.js" });
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const key = (k) => {
    let prevented = false;
    for (const fn of docListeners.keydown || []) fn({ key: k, preventDefault: () => (prevented = true) });
    return prevented;
  };
  return { el: elements, env, clipboard, settle, key };
}

{
  const { el, env, clipboard, settle, key } = await runPopup();
  await settle();
  await el["about-open"].fire("click");
  check(
    "About opens in place with the facts filled in",
    el["main-view"].hidden && !el["about-view"].hidden &&
      el["about-version"].textContent === `Version ${MANIFEST.version}` &&
      el["about-tagline"].textContent === MANIFEST.description &&
      el["about-license"].textContent === "MIT License, © 2026 Nine Point Labs" &&
      el["about-email"].textContent === "help@ninepointlabs.com" &&
      el["about-org"].textContent === "Nine Point Labs" &&
      el["about-created"].textContent === "October 2026" &&
      el["about-privacy"].textContent === About.PRIVACY &&
      el["about-built"].textContent.startsWith("Manifest V3"),
    el["about-version"].textContent
  );
  check("license reader starts hidden", el["about-license-text"].hidden && el["about-license-toggle"].textContent === "Read it");
  await el["about-license-toggle"].fire("click");
  check(
    "Read it shows the full license, button says Hide",
    !el["about-license-text"].hidden &&
      el["about-license-text"].textContent === About.licenseBody(LICENSE) &&
      el["about-license-toggle"].textContent === "Hide" &&
      el["about-license-toggle"].getAttribute("aria-expanded") === "true"
  );
  await el["about-copy-email"].fire("click");
  await el["about-copy-details"].fire("click");
  check(
    "Copy puts only the address on the clipboard; Copy version details the details",
    clipboard[0] === "help@ninepointlabs.com" && clipboard[1] === `Group Anchor ${MANIFEST.version}\n${el["about-built"].textContent}\nlinux x86-64`,
    JSON.stringify(clipboard)
  );
  await el["about-mail"].fire("click");
  check(
    "Email opens a mailto: and nothing else",
    env.tabsCreated.length === 1 && env.tabsCreated[0].url.startsWith("mailto:help@ninepointlabs.com?subject=Group%20Anchor%20"),
    JSON.stringify(env.tabsCreated)
  );
  const prevented = key("Escape");
  check("Esc goes back to the settings", prevented && !el["main-view"].hidden && el["about-view"].hidden);
  check("Esc on the settings view is left to the browser", key("Escape") === false);
  await el["about-open"].fire("click");
  check("reopening About resets the license to hidden", el["about-license-text"].hidden && el["about-license-toggle"].textContent === "Read it");
  await el["about-back"].fire("click");
  check("Back returns to the settings", !el["main-view"].hidden && el["about-view"].hidden);
  check("LICENSE fetched once per popup", env.fetched.length === 1, env.fetched.join(","));
}

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
