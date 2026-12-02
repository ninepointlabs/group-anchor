// Group Anchor popup: a global on/off switch (chrome.storage.sync) and a
// per-window pause (chrome.storage.session). The service worker listens for
// storage changes, so the popup only has to write the values.
//
// The About view (facts in about.js) replaces the settings in place. Back or
// Esc returns to the settings; every time it opens, the license is hidden.

const enabledInput = document.getElementById("enabled");
const pausedInput = document.getElementById("paused");
const pauseRow = document.getElementById("pause-row");

function renderPauseRow() {
  // Pausing a window only matters while the extension is enabled.
  pausedInput.disabled = !enabledInput.checked;
  pauseRow.classList.toggle("disabled", !enabledInput.checked);
}

async function init() {
  const win = await chrome.windows.getCurrent();
  const pausedKey = `paused:${win.id}`;

  const { enabled } = await chrome.storage.sync.get({ enabled: true });
  const session = await chrome.storage.session.get(pausedKey);

  enabledInput.checked = enabled !== false;
  pausedInput.checked = session[pausedKey] === true;
  renderPauseRow();

  enabledInput.addEventListener("change", () => {
    chrome.storage.sync.set({ enabled: enabledInput.checked });
    renderPauseRow();
  });

  pausedInput.addEventListener("change", () => {
    if (pausedInput.checked) {
      chrome.storage.session.set({ [pausedKey]: true });
    } else {
      chrome.storage.session.remove(pausedKey);
    }
  });
}

init();

// ---------------------------------------------------------------------------
// About

const mainView = document.getElementById("main-view");
const aboutView = document.getElementById("about-view");
const licenseToggle = document.getElementById("about-license-toggle");
const licenseText = document.getElementById("about-license-text");
const notice = document.getElementById("about-notice");
const $ = (id) => document.getElementById(id);

let aboutInfo = null;
let noticeTimer = 0;

function setLicenseShown(shown) {
  licenseText.hidden = !shown;
  licenseToggle.textContent = shown ? "Hide" : "Read it";
  licenseToggle.setAttribute("aria-expanded", String(shown));
}

function flash(text) {
  notice.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.textContent = ""), 1500);
}

async function copy(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    flash(label);
  } catch {
    flash("Couldn't copy");
  }
}

async function openAbout() {
  if (!aboutInfo) {
    aboutInfo = await GroupAnchorAbout.load({ chrome, fetch: (url) => fetch(url), navigator });
    $("about-name").textContent = aboutInfo.name;
    $("about-tagline").textContent = aboutInfo.tagline;
    $("about-version").textContent = `Version ${aboutInfo.version}`;
    $("about-org").textContent = aboutInfo.organization;
    $("about-created").textContent = aboutInfo.created;
    $("about-license").textContent = aboutInfo.license;
    licenseText.textContent = aboutInfo.licenseText;
    $("about-email").textContent = aboutInfo.supportEmail;
    $("about-privacy").textContent = aboutInfo.privacy;
    $("about-built").textContent = aboutInfo.builtWith;
  }
  setLicenseShown(false);
  notice.textContent = "";
  mainView.hidden = true;
  aboutView.hidden = false;
  $("about-back").focus();
}

function closeAbout() {
  aboutView.hidden = true;
  mainView.hidden = false;
  $("about-open").focus();
}

$("about-open").addEventListener("click", openAbout);
$("about-back").addEventListener("click", closeAbout);
licenseToggle.addEventListener("click", () => {
  setLicenseShown(licenseText.hidden);
  if (!licenseText.hidden) licenseText.scrollIntoView({ block: "nearest" });
});
$("about-copy-email").addEventListener("click", () => copy(aboutInfo.supportEmail, "Address copied"));
$("about-copy-details").addEventListener("click", () => copy(aboutInfo.details, "Details copied"));
// mailto: only. Opened as a tab so the browser hands it to the mail app; a
// plain link in an extension popup is not reliably followed.
$("about-mail").addEventListener("click", () => {
  chrome.tabs.create({ url: aboutInfo.mailto });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !aboutView.hidden) {
    event.preventDefault();
    closeAbout();
  }
});
