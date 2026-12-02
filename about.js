// Facts and helpers for the popup's About view (popup.html). Plain script, so
// the popup loads it with a <script> tag and Node can load it in a vm for
// tests/about.mjs.
//
// The version and tagline come from manifest.json (chrome.runtime.getManifest)
// and the license from the packaged LICENSE file at run time, so neither is
// copied here and neither can drift from the real files.

var GroupAnchorAbout = (function () {
  var NAME = "Group Anchor";
  var ORGANIZATION = "Nine Point Labs";
  var CREATED = "October 2026"; // first commit: 2026-10-26
  var SUPPORT_EMAIL = "help@ninepointlabs.com";

  // Must stay true to PRIVACY.md and to the code: the only permissions are
  // tabs, tabGroups and storage, and nothing in the extension makes a network
  // request (the one fetch reads the packaged LICENSE file).
  var PRIVACY =
    "No network requests, no telemetry, no Nine Point Labs servers. Group Anchor reads " +
    "tab order, pinned state and groups only to move groups, inside your browser. It never " +
    "reads page content or keeps tab URLs or titles. It saves two settings: on/off (synced " +
    "by your browser if sync is on) and the per-window pause.";

  // "0.1.0" from the manifest, or "" if it is missing or odd.
  function manifestVersion(manifest) {
    var v = manifest && manifest.version;
    return typeof v === "string" && /^[0-9A-Za-z.+-]{1,32}$/.test(v) ? v : "";
  }

  // "MIT License, © 2026 Nine Point Labs" from LICENSE's text: its first line
  // plus its copyright line, as written there.
  function licenseSummary(text) {
    var lines = String(text || "").split("\n");
    var name = "";
    var holder = "";
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line === "") continue;
      if (name === "") name = line;
      var m = /^Copyright\s+(?:\(c\)|©)\s*(.+)$/i.exec(line);
      if (m) {
        holder = "© " + m[1];
        break;
      }
    }
    return holder ? name + ", " + holder : name;
  }

  // LICENSE with one line per paragraph, so it wraps to the popup's width.
  function licenseBody(text) {
    var paras = String(text || "").replace(/\r/g, "").split(/\n\s*\n/);
    var out = [];
    for (var i = 0; i < paras.length; i++) {
      var p = paras[i].split(/\s+/).join(" ").trim();
      if (p !== "") out.push(p);
    }
    return out.join("\n\n");
  }

  // The browser's own name and version from navigator.userAgentData brands
  // (no permission needed), e.g. "Brave 154" or "Chromium 154.0.8037.97".
  // Prefers a vendor brand over plain "Chromium"; skips GREASE brands.
  function browserName(brands) {
    var list = Array.isArray(brands) ? brands : [];
    var chromium = "";
    var vendor = "";
    for (var i = 0; i < list.length; i++) {
      var b = list[i] || {};
      var brand = String(b.brand || "");
      var version = String(b.version || "");
      if (!brand || /not.?a.?brand/i.test(brand)) continue;
      var label = version ? brand + " " + version : brand;
      if (brand === "Chromium") chromium = label;
      else if (!vendor) vendor = label;
    }
    return vendor || chromium;
  }

  // "Manifest V3, plain JavaScript; running in Brave 154 (Chromium 154)".
  function builtWith(browser) {
    return "Manifest V3, plain JavaScript" + (browser ? "; running in " + browser : "");
  }

  // { os: "linux", arch: "x86-64" } from chrome.runtime.getPlatformInfo.
  function platform(info) {
    if (!info || !info.os) return "unknown platform";
    return info.arch ? info.os + " " + info.arch : info.os;
  }

  // Version details to paste into a support email.
  function details(version, browser, platformText) {
    return (
      NAME + " " + (version || "unknown version") + "\n" +
      builtWith(browser) + "\n" +
      (platformText || "unknown platform")
    );
  }

  function mailto(version, detailText) {
    return (
      "mailto:" + SUPPORT_EMAIL +
      "?subject=" + encodeURIComponent(NAME + " " + (version || "")) +
      "&body=" + encodeURIComponent("\n\n--\n" + detailText)
    );
  }

  // Gathers everything the About view shows. `env` holds chrome, fetch and
  // navigator, so tests can stub them. Never throws: a missing piece falls
  // back to a plain label.
  async function load(env) {
    var chrome = env.chrome;
    var manifest = chrome.runtime.getManifest();
    var version = manifestVersion(manifest);

    var licenseText = "";
    try {
      var res = await env.fetch(chrome.runtime.getURL("LICENSE"));
      if (res.ok) licenseText = await res.text();
    } catch (e) {
      licenseText = "";
    }

    var browser = "";
    var uad = env.navigator && env.navigator.userAgentData;
    if (uad) {
      var brands = uad.brands;
      try {
        var high = await uad.getHighEntropyValues(["fullVersionList"]);
        if (high && Array.isArray(high.fullVersionList)) brands = high.fullVersionList;
      } catch (e) {
        // Keep the low-entropy brands (major versions only).
      }
      var name = browserName(brands);
      // Show the Chromium engine version next to a vendor brand.
      var engine = browserName((brands || []).filter(function (b) { return b && b.brand === "Chromium"; }));
      browser = name && engine && name !== engine ? name + " (" + engine + ")" : name;
    }

    var platformText = "unknown platform";
    try {
      platformText = platform(await chrome.runtime.getPlatformInfo());
    } catch (e) {
      // Leave it as unknown.
    }

    var license = licenseSummary(licenseText) || "MIT License";
    var detailText = details(version, browser, platformText);
    return {
      name: NAME,
      tagline: (manifest && manifest.description) || "",
      version: version,
      organization: ORGANIZATION,
      created: CREATED,
      license: license,
      licenseText: licenseBody(licenseText) || license,
      supportEmail: SUPPORT_EMAIL,
      privacy: PRIVACY,
      builtWith: builtWith(browser),
      details: detailText,
      mailto: mailto(version, detailText),
    };
  }

  return {
    NAME: NAME,
    ORGANIZATION: ORGANIZATION,
    CREATED: CREATED,
    SUPPORT_EMAIL: SUPPORT_EMAIL,
    PRIVACY: PRIVACY,
    manifestVersion: manifestVersion,
    licenseSummary: licenseSummary,
    licenseBody: licenseBody,
    browserName: browserName,
    builtWith: builtWith,
    platform: platform,
    details: details,
    mailto: mailto,
    load: load,
  };
})();

if (typeof module !== "undefined") module.exports = GroupAnchorAbout;
