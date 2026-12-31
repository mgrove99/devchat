/* Deleron DevChat — mobile PWA front end.
   Voice in (Web Speech), full chat UI, TTS out on <spoken> tags. */

/* Product version shown in Settings → About: "<release> <build>"
   e.g. "1.1 155". The release part always matches the VERSION file,
   the dist zip, and the latest GitHub tag; the tail is the internal
   build counter — it never resets, it just keeps climbing every local
   iteration so a new build is obvious on his phone. Dev builds stay
   local until the maintainer confirms them, then ship under a clean tag.
   Stamped into client log lines too. */
const APP_VERSION = "1.2 164";

const $ = (id) => document.getElementById(id);
const chat = $("chat"), draft = $("draft"), statusBar = $("statusBar");
const attachBtn = $("attachBtn"), attachInput = $("attachInput"), attachStrip = $("attachStrip");
const composerAttach = $("composerAttach"), composerAttachStrip = $("composerAttachStrip");
const micBtn = $("micBtn"), micLabel = $("micLabel"), modeBtn = $("modeBtn");
const sendBtn = $("sendBtn"), wsBtn = $("wsBtn");
const modelBadge = $("modelBadge"), chatBtn = $("chatBtn"), toolsBadge = $("toolsBadge");
const pickSheet = $("pickSheet"), pickTitle = $("pickTitle"), pickList = $("pickList");
const pickFilter = $("pickFilter");
const composerSheet = $("composerSheet"), composerText = $("composerText");
const composerState = $("composerState"), composerDone = $("composerDone");
const composerClear = $("composerClear");
const composerMic = $("composerMic"), composerSend = $("composerSend");
const menuBtn = $("menuBtn"), menuSheet = $("menuSheet");
const probBtn = $("probBtn"), probSheet = $("probSheet"), probList = $("probList");
const probLog = $("probLog"), probRecheck = $("probRecheck");
const probStop = $("probStop"), probDone = $("probDone");
const probLogin = $("probLogin");
const sbBtn = $("sbBtn"), sbSheet = $("sbSheet"), sbDone = $("sbDone");
const sbModeOn = $("sbModeOn"), sbModeDim = $("sbModeDim");
const sbIdleRow = $("sbIdleRow"), sbIdleDown = $("sbIdleDown");
const sbIdleVal = $("sbIdleVal"), sbIdleUp = $("sbIdleUp");
const sbDimRow = $("sbDimRow"), sbDimDown = $("sbDimDown");
const sbDimVal = $("sbDimVal"), sbDimUp = $("sbDimUp");
const sbWidthDown = $("sbWidthDown"), sbWidthVal = $("sbWidthVal"), sbWidthUp = $("sbWidthUp");
const sbSV = $("sbSV"), sbSVCur = $("sbSVCur"), sbHue = $("sbHue"), sbHueCur = $("sbHueCur");
const sbColorPrev = $("sbColorPrev"), sbColorHex = $("sbColorHex");
const fontBtn = $("fontBtn"), widthBtn = $("widthBtn");
const fontVal = $("fontVal"), fontDown = $("fontDown"), fontUp = $("fontUp");
const wVal = $("wVal"), wDown = $("wDown"), wUp = $("wUp");
const sizeSheet = $("sizeSheet"), widthSheet = $("widthSheet");
const muteBtn = $("muteBtn"), stopSpeakBtn = $("stopSpeakBtn");
const replayBtn = $("replayBtn");
const speakPill = $("speakPill"), muteL1 = $("muteL1"), muteModeLab = $("muteMode");
const remicBtn = $("remicBtn"), usageBtn = $("usageBtn"), actBtn = $("actBtn");
const chimeBtn = $("chimeBtn"), chimeTest = $("chimeTest");
const chimeSoundBtn = $("chimeSoundBtn"), chimeSheet = $("chimeSheet");
const chimeList = $("chimeList"), chimeSave = $("chimeSave");
const usagePill = $("usagePill"), usageSheet = $("usageSheet");
const usageLive = $("usageLive"), usagePick = $("usagePick"), usageDone = $("usageDone");
const chatWrap = $("chatWrap");
const chatRail = $("chatRail"), chatThumb = $("chatThumb");
const chatRailX = $("chatRailX"), chatThumbX = $("chatThumbX");
const actBubble = $("actBubble"), actBubbleHead = $("actBubbleHead");
const actBubbleLatest = $("actBubbleLatest"), actBubbleCount = $("actBubbleCount");
const actBubbleList = $("actBubbleList"), actBubbleGrip = $("actBubbleGrip");
const actSheet = $("actSheet"), actDone = $("actDone"), actVisibleBtn = $("actVisibleBtn");
const actBorderDown = $("actBorderDown"), actBorderVal = $("actBorderVal"), actBorderUp = $("actBorderUp");
const actAlphaDown = $("actAlphaDown"), actAlphaVal = $("actAlphaVal"), actAlphaUp = $("actAlphaUp");
const actSV = $("actSV"), actSVCur = $("actSVCur"), actHue = $("actHue"), actHueCur = $("actHueCur");
const actColorPrev = $("actColorPrev"), actColorHex = $("actColorHex");
const actColorBtn = $("actColorBtn"), actColorPicker = $("actColorPicker");
const actHoldDown = $("actHoldDown"), actHoldVal = $("actHoldVal"), actHoldUp = $("actHoldUp");
const fbBar = $("fbBar"), fbDot = $("fbDot"), fbSheet = $("fbSheet");
const fbSubject = $("fbSubject"), fbMsg = $("fbMsg"), fbReply = $("fbReply");
const fbSend = $("fbSend"), fbStatus = $("fbStatus");
const fbListView = $("fbListView"), fbThreadSheet = $("fbThreadSheet");
const fbThreadReply = $("fbThreadReply");
const fbTicketWrap = $("fbTicketWrap"), fbTicketList = $("fbTicketList");
const fbLab = $("fbLab"), fbHistory = $("fbHistory"), fbToast = $("fbToast");
const fbMsgCount = $("fbMsgCount"), fbThreadMsgCount = $("fbThreadMsgCount");
const fbThreadTitle = $("fbThreadTitle"), fbThreadMeta = $("fbThreadMeta");
const fbThreadMsgs = $("fbThreadMsgs"), fbTicketActions = $("fbTicketActions");
const fbThreadMsg = $("fbThreadMsg"), fbThreadStatus = $("fbThreadStatus"), fbThreadSend = $("fbThreadSend");
const fbFrame = $("fbFrame");
const updBanner = $("updBanner"), updText = $("updText");
const updLink = $("updLink"), updDismiss = $("updDismiss");
const sbColorBtn = $("sbColorBtn"), sbColorPicker = $("sbColorPicker");

let seenIds = new Set();
let lastSpoken = "";
let listening = false;
let wantListening = false;   // user intent — survives pauses while Devin works
let working = false;         // any devin turn is queued/running (global busy)
let micHold = false;         // a turn for THIS chat is queued/running — pauses this window's mic
let rec = null;
/* Persisted like font/width — default muted. A plain `true` here used to
   reset the choice on every reload (and pull-to-refresh IS a reload), so
   the phone "unmuted itself" whenever the page got reloaded. */
let voiceOn = localStorage.getItem("dvb_voice") === "on";
/* Readback style — "full" mirrors the reply near-verbatim, "summary" asks
   the bridge to request a short spoken recap. Travels in each send body;
   persisted per-device. Hold the voice button to change it. */
let voiceMode = localStorage.getItem("dvb_voicemode") || "full";
/* re-mic after reply — same persisted pref as before, now a Settings
   toggle button instead of a dock checkbox. Default off. */
let remic = localStorage.getItem("dvb_remic") === "on";
/* Done chime — audible "Devin finished" cue, independent of voice mute.
   Default on; persists like the other prefs. */
let chimeOn = localStorage.getItem("dvb_chime") !== "off";
let chimeSound = localStorage.getItem("dvb_chime_sound") || "blip";
/* Chat id whose pending work we're watching for the done-chime, plus a
   short suppression window so a manual ■ Stop doesn't chime. */
let chimeHoldChat = null;
let chimeSuppressUntil = 0;
let lastStatus = {};
/* Live activity bubble: which job the bubble belongs to + the signature
   of the last step shown (a new step lands only when it changes), the
   step list for the current turn, and whether the Done summary is up. */
let actJob = null;
let actSig = "";
let actEntries = [];
let actTotal = 0;
let actExpanded = false;
let actFinished = false;
/* The "✓ Done" summary is a receipt, not a resident: it holds actHoldSec
   (Settings → Devin activity → Done timer, half-second steps) then fades
   so the chat owns the screen again. The next turn cancels the fade and
   brings the bubble back into view. */
let actHoldSec = parseFloat(localStorage.getItem("dvb_acthold"));
if (!Number.isFinite(actHoldSec)) actHoldSec = 5;
actHoldSec = Math.min(30, Math.max(0.5, Math.round(actHoldSec * 2) / 2));
let actFadeTimer = null;
/* Floating position: null = dock-pinned default (placeRails owns the
   bottom edge). Once the head is dragged, {x,y} viewport px persists
   in localStorage and placeRails just re-clamps it on-screen. */
let actPos = null;
try {
  const p = JSON.parse(localStorage.getItem("dvb_actpos") || "null");
  if (p && isFinite(p.x) && isFinite(p.y)) actPos = { x: p.x, y: p.y };
} catch (e) { /* corrupt pref — start dock-pinned */ }

/* Floating size: null = default width (CSS) / content height. Once the
   corner grip is dragged, {w,h} viewport px persists in localStorage
   and placeRails re-clamps it on-screen after resizes. */
let actSize = null;
try {
  const s = JSON.parse(localStorage.getItem("dvb_actsize") || "null");
  if (s && isFinite(s.w) && isFinite(s.h)) actSize = { w: s.w, h: s.h };
} catch (e) { /* corrupt pref — start unsized */ }
const ACT_MIN_W = 200, ACT_MIN_H = 60;
function actClampSize(w, h) {
  const m = 12;
  return {
    w: Math.min(Math.max(ACT_MIN_W, w), Math.max(ACT_MIN_W, window.innerWidth - m)),
    h: Math.min(Math.max(ACT_MIN_H, h), Math.max(ACT_MIN_H, window.innerHeight - m)),
  };
}
function actApplySize() {
  if (!actSize) return;
  actSize = actClampSize(actSize.w, actSize.h);
  actBubble.classList.add("sized");
  actBubble.style.width = actSize.w + "px";
  actBubble.style.height = actSize.h + "px";
}
if (actSize) actApplySize();

/* Bridge reachability: pollState failures used to be swallowed as "offline
   blips" — so a dead bridge looked exactly like an idle one. Consecutive
   failures trip bridgeDown: the status bar goes red, a transcript bubble
   explains it, and the problem sheet opens once per outage. */
let pollFails = 0;
let bridgeDown = false;
let downNotified = false;
/* Requests bouncing to the Cloudflare Access login page look exactly like
   a dead bridge at the network level — same rejected fetch. Asking fetch
   NOT to follow redirects exposes the bounce as an "opaqueredirect"
   response, so we can name the real problem: sign-in expired. */
let pollWall = false;
/* The origin behind the tunnel is the SITE PORTAL (:8787) which proxies
   /devin/* to the bridge — so every portal restart looks like a bridge
   outage on the phone. When Cloudflare can't reach the origin it answers
   an HTTP error page — a RESOLVED response with a 5xx status — which is
   a different problem than "no answer at all". Remember which we got. */
let pollErrStatus = 0;

/* Throws a marker error when the response is a redirect wall or an HTTP
   error instead of API data — call right after every fetch with
   redirect:"manual". */
function checkWall(resp) {
  if (resp.type === "opaqueredirect" || (resp.status >= 300 && resp.status < 400)) {
    const e = new Error("redirected to sign-in (status " + resp.status + ")");
    e.accessWall = true;
    throw e;
  }
  if (!resp.ok) {
    const e = new Error("HTTP " + resp.status);
    e.httpStatus = resp.status;
    throw e;
  }
  return resp;
}

/* ---------- return-to-app refresh ----------
   Hidden tabs throttle timers to ~1/min, so a phone left in a pocket
   comes back minutes stale: wall/down flags tripped by throttled polls,
   replies that landed unheard, warning bubbles posted while nobody was
   looking. Coming back: resync immediately, wake parked job pollers,
   and let one fresh poll heal a flagged outage before its warnings
   count — a blip that recovers in seconds never becomes a message. */
let hiddenAt = 0;
let resumeTimer = null;
let resumeGrace = false;   // first successful poll after a resume
let downSince = 0;         // when the current bridgeDown episode began
let probAutoOpened = false; // problem sheet was popped by the app, not the user
const liveJobs = new Set();    // job ids this window still owes a pollJob
const jobPolling = new Set();  // jids with a live pollJob loop
const jobKicks = new Map();    // jid -> wake fn parked inside jobSleep

function onAppResume() {
  if (document.hidden) return;
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    const away = hiddenAt ? Math.round((Date.now() - hiddenAt) / 1000) : 0;
    hiddenAt = 0;
    xlog("resume away=" + away + "s down=" + bridgeDown);
    /* Wake job pollers parked in their 2s sleep — a reply that landed
       while we were away gets handled (and spoken) right now. */
    for (const jid of liveJobs) { const k = jobKicks.get(jid); if (k) k(); }
    resumeGrace = true;
    pollState();
  }, 400);
}

/* pollJob's 2s cadence parks in jobSleep so a resume can wake it
   instantly instead of waiting out a throttled timer. */
function jobSleep(jid, ms) {
  return new Promise((res) => {
    const t = setTimeout(() => { jobKicks.delete(jid); res(); }, ms);
    jobKicks.set(jid, () => { clearTimeout(t); jobKicks.delete(jid); res(); });
  });
}

/* Unsent words survive reloads (wall auto-reload, pull-refresh, crash) —
   the draft box is the one thing worse to lose than a stale message. */
const DRAFT_KEY = "dvb_draft";
function stashDraft() {
  try {
    const v = draft.value || "";
    if (v) sessionStorage.setItem(DRAFT_KEY, v);
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch (_) {}
}
function restoreDraft() {
  try {
    const v = sessionStorage.getItem(DRAFT_KEY) || "";
    if (v && !draft.value) draft.value = v;
  } catch (_) {}
}
draft.addEventListener("input", stashDraft);
setInterval(stashDraft, 1500); // recognizer writes draft.value without events
addEventListener("pagehide", stashDraft);

/* ---------- image attachments ----------
   Paperclip uploads land in the bridge's attachments/ folder; the send
   payload carries only {id,name}; the backend resolves the saved path and
   adds it to the Devin prompt. Chips preview in both the dock strip and
   the composer strip. */
const ATTACH_MAX = 4;
const ATTACH_MAX_BYTES = 12 * 1024 * 1024;
let pendingAttachments = [];
const attachmentUploads = new Set();

function attachUrl(a) {
  return a.url || (a.id ? "api/attachments/" + a.id : (a.preview || ""));
}

function paintAttachStrip(strip) {
  if (!strip) return;
  strip.innerHTML = "";
  strip.hidden = !pendingAttachments.length;
  pendingAttachments.forEach((a) => {
    const chip = document.createElement("span");
    chip.className = "attach-chip" + (a.status === "uploading" ? " uploading" : "");
    const link = document.createElement("a");
    link.href = a.preview || "#";
    link.target = "_blank";
    link.rel = "noopener";
    const img = document.createElement("img");
    img.src = a.preview || "";
    img.alt = a.name || "attachment";
    link.appendChild(img);
    chip.appendChild(link);
    const x = document.createElement("button");
    x.type = "button";
    x.className = "attach-x";
    x.textContent = "×";
    x.title = "Remove attachment";
    x.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      removeAttachment(a);
    };
    chip.appendChild(x);
    strip.appendChild(chip);
  });
}

function renderAttachStrips() {
  paintAttachStrip(attachStrip);
  paintAttachStrip(composerAttachStrip);
}

function removeAttachment(a) {
  a.dead = true;
  const i = pendingAttachments.indexOf(a);
  if (i >= 0) pendingAttachments.splice(i, 1);
  if (a.localUrl) { try { URL.revokeObjectURL(a.localUrl); } catch (_) {} }
  renderAttachStrips();
}

function clearAttachments() {
  pendingAttachments.slice().forEach(removeAttachment);
}

async function settleAttachments() {
  if (attachmentUploads.size) await Promise.all([...attachmentUploads]);
}

function trackAttachmentUpload(p) {
  attachmentUploads.add(p);
  p.finally(() => attachmentUploads.delete(p));
}

function addAttachmentFile(file) {
  if (!file) return;
  if (pendingAttachments.length >= ATTACH_MAX) {
    sysBubble("Attach no more than " + ATTACH_MAX + " images.", true);
    return;
  }
  if (file.size > ATTACH_MAX_BYTES) {
    sysBubble("Image is too large (12 MB max).", true);
    return;
  }
  let localUrl = "";
  try { localUrl = URL.createObjectURL(file); } catch (_) {}
  const item = {
    id: "",
    name: file.name || "screenshot",
    preview: localUrl,
    localUrl,
    status: "uploading",
    size: file.size,
    dead: false,
  };
  pendingAttachments.push(item);
  renderAttachStrips();
  const p = (async () => {
    const fd = new FormData();
    fd.append("file", file, file.name || "screenshot");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const resp = await fetch("api/attachments", {
        method: "POST",
        body: fd,
        redirect: "manual",
        signal: ctrl.signal,
      });
      const meta = await resp.json().catch(() => ({}));
      if (resp.type === "opaqueredirect" || (resp.status >= 300 && resp.status < 400)) {
        const e = new Error("redirected to sign-in");
        e.accessWall = true;
        throw e;
      }
      if (!resp.ok) throw new Error(meta.detail || ("HTTP " + resp.status));
      if (item.dead) return;
      Object.assign(item, {
        id: meta.id,
        name: meta.name || item.name,
        preview: meta.url || (meta.id ? "api/attachments/" + meta.id : item.preview),
        url: meta.url,
        status: "ready",
        size: meta.size || item.size,
        mime: meta.mime || "",
      });
      if (item.localUrl) { try { URL.revokeObjectURL(item.localUrl); } catch (_) {} item.localUrl = ""; }
    } catch (e) {
      if (!item.dead) {
        removeAttachment(item);
        sysBubble("Couldn't attach image — " + ((e && e.message) || e), true);
      }
    } finally {
      clearTimeout(timer);
      renderAttachStrips();
    }
  })();
  trackAttachmentUpload(p);
}

let attachBlocked = false;
let attachToastTimer = null;
const tryAttach = () => {
  if (attachBlocked) {
    fbToast.textContent = "This model can't attach images.";
    fbToast.hidden = false;
    clearTimeout(attachToastTimer);
    attachToastTimer = setTimeout(() => { fbToast.hidden = true; }, 3500);
    return;
  }
  attachInput.click();
};
attachBtn.onclick = tryAttach;
composerAttach.onclick = tryAttach;
attachInput.addEventListener("change", () => {
  const files = [...(attachInput.files || [])];
  attachInput.value = "";
  files.forEach(addAttachmentFile);
});
/* Desktop-style clipboard image paste: a copied screenshot becomes a normal
   attachment upload instead of pasting nothing. */
function handleImagePaste(e) {
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  let handled = false;
  for (const it of items) {
    if (it.kind === "file" && it.type && it.type.indexOf("image/") === 0) {
      const f = it.getAsFile();
      if (f) { addAttachmentFile(f); handled = true; }
    }
  }
  if (handled) e.preventDefault();
}
composerText.addEventListener("paste", handleImagePaste);
draft.addEventListener("paste", handleImagePaste);
renderAttachStrips();

/* ---------- Android share target ----------
   Share -> DevCHAT POSTs the image to /share-target, which saves it like a
   paperclip upload and redirects here with ?shared_image=<id>. Once the
   chat list is known we stage it as a pending chip on this device's last
   chat (localStorage), falling back to the most recently updated chat. */
let sharedHandled = false;
let sharedWaitingChat = false;

function clearSharedParams() {
  try {
    const p = new URLSearchParams(location.search);
    ["shared_image", "shared_name", "shared_error"].forEach((k) => p.delete(k));
    const q = p.toString();
    history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  } catch (_) {}
}

function mostRecentChatId() {
  let best = "", bestT = -1;
  for (const c of chatCatalog) {
    const t = Number(c.updated) || 0;
    if (t >= bestT) { bestT = t; best = c.id; }
  }
  return best;
}

function sharedChatTarget() {
  if (sharedPreferredChat && chatCatalog.some((c) => c.id === sharedPreferredChat))
    return sharedPreferredChat;
  return mostRecentChatId() || chatId;
}

function stageSharedAttachment() {
  const id = sharedImageId;
  if (!id) return;
  pendingAttachments.push({
    id,
    name: sharedImageName || "shared image",
    preview: "api/attachments/" + id,
    url: "api/attachments/" + id,
    status: "ready",
    size: 0,
    mime: "",
    dead: false,
  });
  renderAttachStrips();
  setStatusText("Shared image attached — add text or hit Send.", 6);
}

function maybeStageShared() {
  if (sharedHandled) return;
  if (sharedError) {
    sharedHandled = true;
    clearSharedParams();
    sysBubble("Shared image didn't come through — " + sharedError, true);
    return;
  }
  if (!sharedImageId || !chatCatalog.length) return;
  const target = sharedChatTarget();
  if (target && target !== chatId) {
    if (!sharedWaitingChat) {
      sharedWaitingChat = true;
      const row = chatCatalog.find((c) => c.id === target) || {};
      switchChat({ key: target, id: target, title: row.title || target, desc: row.desc || "" });
    }
    return;
  }
  sharedWaitingChat = false;
  sharedHandled = true;
  clearSharedParams();
  stageSharedAttachment();
}

/* Reload that lets a pending service-worker update take over first —
   the OLD worker can still swallow the navigation into its cache
   fallback, which is how "Log in again" used to appear to do nothing. */
function softReload() {
  stashDraft();
  const go = () => setTimeout(() => location.reload(), 300);
  if (!("serviceWorker" in navigator)) return go();
  navigator.serviceWorker.getRegistration()
    .then((reg) => (reg ? reg.update().catch(() => {}) : null))
    .then(() => new Promise((r) => setTimeout(r, 700)))
    .then(go)
    .catch(go);
}

/* A real Cloudflare Access wall can only be fixed by a reload — it lands
   on the Access sign-in, then back on the app. Do it automatically,
   guarded to once per 2 min per tab so a false positive can't loop. */
const WALL_RELOAD_KEY = "dvb_wall_reload";
function maybeWallReload() {
  try {
    const last = Number(sessionStorage.getItem(WALL_RELOAD_KEY) || 0);
    if (Date.now() - last < 120000) return;
    sessionStorage.setItem(WALL_RELOAD_KEY, String(Date.now()));
    /* One-shot mic intent across the sign-in round-trip. */
    sessionStorage.setItem("dvb_resume_mic", wantListening ? "1" : "0");
  } catch (_) { return; }
  xlog("access wall — auto reload for sign-in");
  softReload();
}

function fmtAge(secs) {
  return secs < 60 ? secs + "s" : Math.round(secs / 60) + "m";
}

/* Chats: ?chat=c2 pins this window to a chat (two-window mode); otherwise
   the window follows the server's active chat. ?shared_image=<id> is the
   Android share-target landing param — staged below once chats load. */
const BOOT_PARAMS = new URLSearchParams(location.search);
const PINNED_CHAT = BOOT_PARAMS.get("chat") || "";
const sharedImageId = BOOT_PARAMS.get("shared_image") || "";
const sharedImageName = BOOT_PARAMS.get("shared_name") || "";
const sharedError = BOOT_PARAMS.get("shared_error") || "";
/* Captured before the first pollState can overwrite it — the share target
   should land on the chat this device was last using, not whatever chat
   the server happens to have active globally. */
const sharedPreferredChat = (() => {
  try { return localStorage.getItem("dvb_active_chat") || ""; } catch (_) { return ""; }
})();
let chatId = PINNED_CHAT;
let chatTitle = "";
let chatDesc = "";
let chatCatalog = [];

/* The chat this device was last looking at — the share target uses it to
   pick where a shared screenshot lands. Updated whenever the unpinned
   window's chat changes (see pollState). */
function rememberActiveChat(id) {
  try { if (id) localStorage.setItem("dvb_active_chat", id); } catch (_) {}
}

/* ---------- tiny markdown (enough for chat: code, bold, links, tables) ---------- */
function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escAttr(s) {
  return esc(s).replace(/"/g, "&quot;");
}
function md(src) {
  const blocks = [];
  src = src.replace(/```[\w-]*\n([\s\S]*?)```/g, (_, c) => {
    blocks.push(c);
    return "" + (blocks.length - 1) + "";
  });
  let h = esc(src);
  h = h.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  h = h.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  h = h.replace(/(^|\s)\*([^*\n]+)\*/g, "$1<i>$2</i>");
  // markdown tables → html
  h = h.replace(/((?:^|\n)(?:\|[^\n]+\|\n?)+)/g, (tbl) => {
    const rows = tbl.trim().split("\n").filter((r) => !/^\|[\s:|-]+\|$/.test(r.trim()));
    if (!rows.length) return tbl;
    const tds = rows.map((r, i) => {
      const cell = i === 0 ? "th" : "td";
      const tdsx = r.trim().replace(/^\||\|$/g, "").split("|").map((c) => `<${cell}>${c.trim()}</${cell}>`).join("");
      return `<tr>${tdsx}</tr>`;
    }).join("");
    return `\n<table>${tds}</table>\n`;
  });
  h = h.replace(/\n{2,}/g, "<br><br>").replace(/\n/g, "<br>");
  h = h.replace(/(\d+)/g, (_, i) => `<div class="codeblock"><button class="codecopy" type="button" aria-label="Copy code" title="Copy"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5v-2a1.5 1.5 0 0 0-1.5-1.5H3.5A1.5 1.5 0 0 0 2 3.5V9a1.5 1.5 0 0 0 1.5 1.5h2"/></svg></button><pre><code>${esc(blocks[+i])}</code></pre></div>`);
  return h;
}

/* ---------- transcript ---------- */
/* Re-anchor on replies: a fresh Devin reply after your question scrolls
   so YOUR bubble sits at the top of the window — no hunting up-screen to
   find where the answer starts. Later messages don't yank your reading
   position unless you're already at the bottom. */
let lastUserEl = null;
let awaitingReply = false;

function nearBottom() {
  return chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120;
}

function resetChatView() {
  seenIds.clear();
  chat.innerHTML = "";
  clearAttachments();
  lastUserEl = null;
  awaitingReply = false;
  syncNoted = {};
  actJob = null;
  actSig = "";
  actEntries = [];
  actTotal = 0;
  actFinished = false;
  actCancelFade();
  actBubble.hidden = true;
}

function renderMsg(m) {
  if (seenIds.has(m.id)) return;
  seenIds.add(m.id);
  const div = document.createElement("div");
  /* "note" rows are DevChat's own sync-check markers — rendered as the
     small dashed internal line, not a Devin bubble. */
  div.className =
    "msg " +
    (m.role === "user" ? "user"
      : m.role === "note" ? "note" + (m.warn ? " warn" : "")
      : "devin");
  if (m.role === "note" && m.continued && m.continued.id) {
    div.classList.add("continued");
    div.title = "Open " + (m.continued.title || m.continued.id);
    div.addEventListener("click", () =>
      switchChat({
        key: m.continued.id,
        id: m.continued.id,
        title: m.continued.title || m.continued.id,
      }));
  }
  let text = m.text || "";
  if (m.role === "devin") {
    text = text.replace(/<spoken>[\s\S]*?<\/spoken>/gi, "").trim();
    div.innerHTML = md(text);
  } else {
    div.textContent = text;
  }
  (m.attachments || []).forEach((att) => {
    const wrap = document.createElement("a");
    wrap.className = "msg-attach";
    wrap.href = attachUrl(att);
    wrap.target = "_blank";
    wrap.rel = "noopener";
    const img = document.createElement("img");
    img.src = wrap.href;
    img.alt = att.name || "attachment";
    img.loading = "lazy";
    wrap.appendChild(img);
    if (att.name) {
      const cap = document.createElement("span");
      cap.className = "msg-attach-name";
      cap.textContent = att.name;
      wrap.appendChild(cap);
    }
    div.appendChild(wrap);
  });
  chat.appendChild(div);
  if (m.role === "user") {
    lastUserEl = div;
    awaitingReply = true;
    syncNoted = {}; // new send → fresh disconnect-check notes
    chat.scrollTop = chat.scrollHeight;
    /* Same-poll layout shifts (status bar sliding in right after) can
       still clip the bottom — re-assert next frame so the whole bubble
       lands in view. */
    requestAnimationFrame(() => { chat.scrollTop = chat.scrollHeight; });
  } else if (awaitingReply && lastUserEl && lastUserEl.isConnected) {
    awaitingReply = false;
    chat.scrollTop = Math.max(0, lastUserEl.offsetTop - chat.offsetTop - 8);
  } else if (nearBottom()) {
    chat.scrollTop = chat.scrollHeight;
  }
}

/* Live activity bubble: while a Devin turn runs for the chat on screen,
   each new tool-call title lands inside a floating bubble pinned above
   the dock — the step list stays visible so you watch it accumulate,
   tap the head to collapse to just the latest step, and when the turn
   ends it folds into a "✓ Done — N steps" summary you can tap to review.
   Client-side only (per view); the stored transcript is untouched. */
const ACT_MAX = 200;

function actRender(latest) {
  actBubbleLatest.textContent = latest;
  actBubbleCount.textContent = actTotal > 1 ? actTotal + " steps" : "";
  actBubbleCount.hidden = actTotal <= 1;
  actBubbleList.textContent = "";
  for (const t of actEntries) {
    const row = document.createElement("div");
    row.className = "act-bubble-row";
    row.textContent = t;
    actBubbleList.appendChild(row);
  }
  actBubbleList.scrollTop = actBubbleList.scrollHeight;
}

function actSetOpen(open) {
  actExpanded = open;
  actBubble.classList.toggle("open", open);
  actBubbleHead.setAttribute("aria-expanded", String(open));
}

function actCancelFade() {
  clearTimeout(actFadeTimer);
  actFadeTimer = null;
  actBubble.classList.remove("faded");
}

function actScheduleFade() {
  actCancelFade();
  actFadeTimer = setTimeout(() => {
    actFadeTimer = null;
    actBubble.classList.add("faded");
  }, actHoldSec * 1000);
}

/* ---------- drag-to-move ----------
   The head bar is the handle: a tap still folds the step list, but once
   the pointer travels ~8px it becomes a drag that re-anchors the card
   from bottom-centered to free left/top. The spot persists across
   reloads; double-tap re-docks it. The step list keeps its own scroll —
   only the head drags. */
const ACT_DRAG_PX = 8;
let actDrag = null;
let actSuppressClick = false;

function actClampPos(x, y) {
  const r = actBubble.getBoundingClientRect();
  const m = 6;
  return {
    x: Math.min(Math.max(m, x), Math.max(m, window.innerWidth - r.width - m)),
    y: Math.min(Math.max(m, y), Math.max(m, window.innerHeight - r.height - m)),
  };
}

function actDragMove(e) {
  if (!actDrag || e.pointerId !== actDrag.id) return;
  if (!actDrag.moved) {
    if (Math.hypot(e.clientX - actDrag.x0, e.clientY - actDrag.y0) < ACT_DRAG_PX) return;
    actDrag.moved = true;
    /* Freeze at the rendered spot, then track the pointer minus the
       grab offset so the card doesn't jump on first movement. */
    const r = actBubble.getBoundingClientRect();
    actDrag.ox = actDrag.x0 - r.left;
    actDrag.oy = actDrag.y0 - r.top;
    actBubble.style.left = r.left + "px";
    actBubble.style.top = r.top + "px";
    actBubble.style.bottom = "auto";
    actBubble.style.transform = "none";
    actBubble.classList.add("dragging");
    try { actBubbleHead.setPointerCapture(actDrag.id); } catch (err) {}
  }
  actPos = actClampPos(e.clientX - actDrag.ox, e.clientY - actDrag.oy);
  actBubble.style.left = actPos.x + "px";
  actBubble.style.top = actPos.y + "px";
}

function actDragEnd(e) {
  if (!actDrag || e.pointerId !== actDrag.id) return;
  const moved = actDrag.moved;
  actDrag = null;
  actBubble.classList.remove("dragging");
  if (moved) {
    /* The click that follows pointerup must not toggle the step list —
       the flag clears on the next pointerdown, so a click that never
       fires can't eat a later tap. */
    actSuppressClick = true;
    try { localStorage.setItem("dvb_actpos", JSON.stringify(actPos)); } catch (err) {}
  }
}

function actResetPos() {
  actPos = null;
  try { localStorage.removeItem("dvb_actpos"); } catch (err) {}
  actBubble.style.left = "";
  actBubble.style.top = "";
  actBubble.style.bottom = "";
  actBubble.style.transform = "";
  placeRails();
}

/* pollState calls this with THIS chat's pending jobs. A new job resets
   the bubble; each distinct activity title appends one step; a running
   job with no progress signal yet gets a single "working" marker, and a
   queued job gets one "Queued" step. */
function updateActivityFeed(jobs) {
  const running = jobs.find((j) => j.status === "running");
  const queued = jobs.find((j) => j.status === "queued");
  if (!running && !queued) {
    if (actEntries.length && !actFinished) {
      /* Turn ended — fold to a Done summary; the step list stays one
         tap away for a few seconds, then the bubble fades so the
         answer owns the screen. The next turn brings it back. */
      actFinished = true;
      actBubbleLatest.textContent =
        "✓ Done — " + actTotal + " step" + (actTotal === 1 ? "" : "s");
      actBubbleCount.hidden = true;
      actSetOpen(false);
      actBubble.hidden = false;
      actScheduleFade();
    } else if (!actEntries.length) {
      actCancelFade();
      actBubble.hidden = true;
    }
    actJob = null;
    actSig = "";
    return;
  }
  const job = running || queued;
  if (job.id !== actJob) {
    actJob = job.id;
    actSig = "";
    actEntries = [];
    actTotal = 0;
    actFinished = false;
    actCancelFade();
    actSetOpen(true);
  }
  if (running) {
    const line = (running.activity && running.activity.line) || "";
    const sig = "run:" + line;
    if (sig === actSig) return;
    actSig = sig;
    const text = line ? "⚙ " + line : "⚙ Devin is working…";
    actEntries.push(text);
    actTotal++;
    if (actEntries.length > ACT_MAX) actEntries.shift();
    actRender(text);
    actBubble.hidden = false;
  } else {
    if (actSig === "queued") return;
    actSig = "queued";
    actEntries.push("… Queued — waiting for the current task");
    actTotal++;
    actRender("… Queued — waiting for the current task");
    actBubble.hidden = false;
  }
}

async function pollState() {
  /* Tag the poll with the chat it was issued for: the 3s interval tick can
     be in-flight for the OLD chat when the user switches — without this
     guard that stale response lands after the switch, resets chatId, and
     snaps the view back (the flash-then-flip-back bug). */
  const reqChat = chatId;
  try {
    const url = "api/state" + (reqChat ? "?chat=" + encodeURIComponent(reqChat) : "");
    const s = await checkWall(await fetch(url, { redirect: "manual" })).json();
    /* Stale-shell self-heal: the server reports the UI build on disk.
       If a cache (Cloudflare edge, browser, SW) gave us an older build,
       jump to a ?v= URL — a new cache key everywhere — which forces the
       real files. Guard flag stops a reload loop if even that URL is
       somehow stale. */
    if (s.ui_version && s.ui_version !== APP_VERSION) {
      /* Timestamped guard: a stale cache can make the reload land on the
         SAME old build (e.g. index.html still pinning an old ?v=), so a
         permanent flag would wedge the session on the stale version.
         Retry once a minute — caches flush eventually. */
      const flag = "dvb_upd_" + s.ui_version;
      const last = +sessionStorage.getItem(flag) || 0;
      if (Date.now() - last > 60000) {
        sessionStorage.setItem(flag, String(Date.now()));
        location.replace(location.pathname + "?v=" + encodeURIComponent(s.ui_version));
        return;
      }
    }
    pollWall = false;
    pollErrStatus = 0;
    if (bridgeDown) {
      const downFor = downSince ? Date.now() - downSince : 0;
      const autoSheet = probAutoOpened;
      downSince = 0;
      probAutoOpened = false;
      bridgeDown = false;
      downNotified = false;
      /* Heal quietly: warnings posted during the outage are DOM-only —
         a short blip erases itself instead of leaving "something didn't
         happen" messages in the transcript, and the auto-opened problem
         sheet closes rather than showing a stale diagnosis. The "back
         online" bubble is reserved for real outages (>90s). */
      chat.querySelectorAll(".msg.sys-warn").forEach((n) => n.remove());
      if (downFor > 90000) sysBubble("Bridge is back — reconnected.");
      if (autoSheet && !probSheet.hidden) probSheet.hidden = true;
    }
    if (resumeGrace) {
      /* First good poll after a resume wipes warnings posted while
         hidden — they describe a moment that no longer exists. */
      resumeGrace = false;
      chat.querySelectorAll('.msg.sys-warn[data-hid="1"]').forEach((n) => n.remove());
    }
    pollFails = 0;
    if (reqChat !== chatId) return; // switched mid-flight — drop stale state
    hideSwitching();
    lastStatus = s;
    /* Server moved the active chat under us (another window switched):
       whatever is speaking belongs to the old chat — cut it. */
    if (chatId && s.chat && s.chat !== chatId) stopSpeech();
    chatId = s.chat || chatId;
    if (!PINNED_CHAT) rememberActiveChat(chatId);
    chatTitle = s.chat_title || "";
    chatDesc = s.chat_desc || "";
    chatCatalog = s.chats || [];
    setChatBtn();
    (s.transcript || []).forEach(renderMsg);
    /* The mic holds only for jobs on the chat this window shows — a turn
       on some other chat shouldn't stop dictation here, nor blip a
       restart when it finishes. */
    const hold = (s.pending || []).some((p) => !p.chat || p.chat === chatId);
    if (s.busy !== working || hold !== micHold) {
      working = s.busy;
      micHold = hold;
      paintMicUI();
    }
    updateActivityFeed((s.pending || []).filter((p) => !p.chat || p.chat === chatId));
    if (typeof s.feedback_unread === "number") fbApplyUnread(s.feedback_unread);
    /* Done-chime: this chat went from having pending work to none —
       Devin finished (or errored). Tracked per-chat so switching chats
       can't fake a completion, and a manual stop suppresses it. */
    if (hold) chimeHoldChat = chatId;
    else if (chimeHoldChat === chatId) { chimeHoldChat = null; maybeDoneChime(); }
    else chimeHoldChat = null;
    setStatus(s);
    if (s.mode && s.mode !== modeBtn.dataset.mode) setModeBtn(s.mode);
    if (s.model && s.model !== currentModelUid) { currentModelUid = s.model; setBadge(); }
    /* Tools-confirmed badge, three states: bright ✓ when the bridge
       verified tool-enabled agent_mode; dimmed placeholder in read-only
       modes (ask/plan — nothing to confirm); hidden entirely when a write
       mode is selected but unconfirmed — the visible "not verified" flag. */
    const readOnly = s.mode === "ask" || s.mode === "plan";
    toolsBadge.hidden = !(s.tools_ok || readOnly);
    toolsBadge.classList.toggle("dim", !s.tools_ok);
    toolsBadge.textContent =
      (s.tools_ok ? "✓ " : "") + (s.mode || "").toUpperCase();
    if (s.last_spoken) lastSpoken = s.last_spoken;
    maybeStageShared();
  } catch (e) {
    pollWall = !!e.accessWall;
    pollErrStatus = e.httpStatus || 0;
    pollFails++;
    /* A redirect wall while we're looking at the screen auto-reloads
       into the Access sign-in — no need to find the button. */
    if (e.accessWall && !document.hidden) maybeWallReload();
    if (pollFails === 2 || pollFails % 20 === 0)
      xlog("pollState fail #" + pollFails + (pollWall ? " [sign-in wall]" : "") + ": " + e);
    if (pollFails >= 2 && !bridgeDown) {
      bridgeDown = true;
      downSince = Date.now();
      setStatus(lastStatus);
      sysBubble("Can't reach the bridge — taps won't go through until it's back. Tap the red bar for details.", true);
      /* Some feedback is better than none: open the problem sheet once per
         outage, unless another sheet has the user's attention. */
      if (!downNotified && pickSheet.hidden && menuSheet.hidden &&
          composerSheet.hidden && switchVeil.hidden && sbSheet.hidden) {
        downNotified = true;
        probAutoOpened = true;
        openProblemSheet();
      }
    }
  }
}

/* A setStatusText note holds for a few seconds so one-off messages (mic
   errors, "Stopped.") aren't wiped by the 1s status refresh tick. */
let statusNote = null;

function setStatus(s) {
  /* Un/hiding this bar changes the chat scrollport height. A fresh user
     bubble pops in fully scrolled, then loses its lower half when the
     "working…" bar slides in — so if we were parked at the bottom, stay
     there after the toggle. */
  const wasBottom = nearBottom();
  const prevHidden = statusBar.hidden;
  const repin = () => {
    if (wasBottom && statusBar.hidden !== prevHidden)
      chat.scrollTop = chat.scrollHeight;
  };
  if (bridgeDown) {
    statusBar.hidden = false;
    statusBar.innerHTML =
      `<span class="spin">●</span> ` +
      esc(pollWall ? "Sign-in expired — tap for details"
        : pollErrStatus ? "Portal answered HTTP " + pollErrStatus + " — tap for details"
        : "Can't reach the bridge — tap for details");
    statusBar.classList.add("down");
    statusBar.classList.remove("stale", "stuck");
    repin();
    return;
  }
  statusBar.classList.remove("down");
  if (statusNote && Date.now() < statusNote.until) {
    statusBar.hidden = false;
    statusBar.textContent = statusNote.text;
    repin();
    return;
  }
  statusNote = null;
  if (s.busy && s.pending && s.pending.length) {
    const j = s.pending[0];
    const secs = Math.round(Date.now() / 1000 - j.started);
    const a = j.activity || {};
    /* Real progress: the session's latest tool call when known, else its
       last-activity age — so a quiet stretch reads as alive-vs-stuck, not
       a pulse that never changes. Amber once it's been quiet >90s, red
       past 5m. A fresh chat's turn has no session row yet (a.age null),
       so its own elapsed time is the quiet signal — a stuck STARTUP used
       to sit at "working… Ns" forever with no color change. */
    const quiet = a.age != null ? a.age : secs;
    let tail;
    if (a.line && (a.age == null || a.age <= 90)) tail = " · " + a.line;
    else if (a.age != null) tail = " · last activity " + fmtAge(a.age) + " ago";
    else tail = " · no progress signal yet";
    statusBar.hidden = false;
    statusBar.innerHTML =
      `<span class="spin">●</span> ` +
      esc(`Devin is ${j.status === "queued" ? "queued" : "working"}… ${secs}s${tail}`) +
      (s.pending.length > 1 ? ` (+${s.pending.length - 1} more)` : "") +
      esc(" · tap for details");
    statusBar.classList.toggle("stale", quiet > 90 && quiet <= 300);
    statusBar.classList.toggle("stuck", quiet > 300);
  } else {
    statusBar.hidden = true;
    statusBar.classList.remove("stale", "stuck");
  }
  repin();
}

/* ---------- "What's happening" diagnosis sheet ----------
   Tapping the status bar (or Settings → What's happening) opens a sheet
   listing what the app currently sees: reachability, per-job liveness,
   missing pieces, and the bridge.log tail. */
async function openProblemSheet() {
  probSheet.hidden = false;
  probList.innerHTML =
    `<div class="prob-row"><span class="prob-ico">●</span>` +
    `<span class="prob-txt"><b>Checking…</b></span></div>`;
  probLog.hidden = true;
  let d = null;
  try {
    d = await checkWall(await fetch("api/diagnose", { redirect: "manual" })).json();
  } catch (e) {
    if (e && e.accessWall) pollWall = true;
    if (e && e.httpStatus) pollErrStatus = e.httpStatus;
    /* bridge down or walled — diagnose from local state */
  }
  renderDiagnosis(d);
}

function diagnosisRows(d) {
  const rows = [];
  const row = (cls, ico, head, det) => rows.push({ cls, ico, head, det });
  if (!d) {
    if (pollWall)
      row("bad", "🔑", "Sign-in expired (Cloudflare Access)",
        "Requests are bouncing to the Access login page instead of reaching " +
        "the bridge — that's why nothing responds. Tap 'Log in again', do " +
        "the Cloudflare sign-in, and the app reloads connected.");
    else if (pollErrStatus)
      row("warn", "!", `Portal answered HTTP ${pollErrStatus}`,
        "Cloudflare reached the PC but the SITE portal didn't answer — " +
        "almost always the portal mid-restart for a deploy. DevChat rides " +
        "through the portal, so it goes quiet for those few seconds too. " +
        "If this persists, restart the portal on the PC.");
    else
      row("bad", "✕", "No response at all",
        `api/state has failed ${pollFails}× in a row with no HTTP answer. ` +
        `Check: phone on a working network? Cloudflare tunnel up? ` +
        `start-bridge running on the PC?`);
    return rows;
  }
  if (!d.devin_exe_exists)
    row("bad", "✕", "devin.exe not found", d.devin_exe);
  if (d.workspace && !d.workspace_exists)
    row("bad", "✕", "Workspace folder is missing", d.workspace);
  if (!d.sessions_db_exists)
    row("warn", "!", "No CLI session database",
      "Progress tracking can't see inside Devin — the 'last activity' signal stays blind.");
  const jobs = d.pending || [];
  for (const j of jobs) {
    const secs = Math.max(0, Math.round(Date.now() / 1000 - j.started));
    const a = j.activity;
    const who = j.chat ? " on " + j.chat : "";
    if (j.status === "queued") {
      row("", "…", `Queued${who} — waiting ${fmtAge(secs)}`,
        "Another turn is still running ahead of it.");
    } else if (a && a.age != null) {
      if (a.age <= 90)
        row("good", "✓", `Working${who} — ${fmtAge(secs)} in`,
          "Last activity " + fmtAge(a.age) + " ago" +
          (a.line ? ": " + a.line : "."));
      else if (a.age <= 300)
        row("warn", "!", `Quiet${who} — ${fmtAge(a.age)} since last activity`,
          (a.line ? "Last seen: " + a.line + ". " : "") +
          "Could be deep thinking — or stalled. If it stays quiet, Stop and resend.");
      else
        row("bad", "✕", `Looks stuck${who} — no activity for ${fmtAge(a.age)}`,
          (a.line ? "Last seen: " + a.line + ". " : "") +
          "Headless turns can stall on a question they can't answer. " +
          "Stop and resend, or open the session in Devin Desktop.");
    } else if (secs < 60) {
      row("", "…", `Starting up${who} — ${fmtAge(secs)}`,
        "Devin CLI is spinning up; no session recorded yet.");
    } else {
      row("warn", "!", `No progress signal${who} — running ${fmtAge(secs)}`,
        "This turn never registered a session. If it's been minutes, " +
        "Stop and resend — the CLI may be stuck starting up.");
    }
  }
  const hb = d.latest_cli_activity;
  if (hb && hb.age != null)
    row(hb.age <= 90 ? "good" : "", "i", "CLI heartbeat (any chat)",
      "Newest session write " + fmtAge(hb.age) + " ago.");
  if (!jobs.length)
    row("good", "✓", "All quiet — no problems seen",
      "Bridge healthy" + (d.uptime != null ? " (up " + fmtAge(d.uptime) + ")" : "") +
      ", nothing running.");
  return rows;
}

function renderDiagnosis(d) {
  probList.innerHTML = diagnosisRows(d).map((r) =>
    `<div class="prob-row ${r.cls}"><span class="prob-ico">${r.ico}</span>` +
    `<span class="prob-txt"><b>${esc(r.head)}</b>` +
    (r.det ? `<span class="prob-det">${esc(r.det)}</span>` : "") +
    `</span></div>`
  ).join("");
  /* client: lines are the phone's own chatter — hide them so real bridge
     errors aren't buried. */
  const tail = d ? (d.log_tail || []).filter((l) => !/^client:/.test(l)) : [];
  probLog.hidden = !tail.length;
  if (tail.length) probLog.textContent = "bridge.log tail:\n" + tail.slice(-12).join("\n");
  probStop.hidden = !(d && d.busy);
  /* Any unreachable state gets a reload path — for the sign-in wall it's
     THE fix (reload lands on the Access login, then back on the app). */
  probLogin.hidden = !!d;
  probLogin.textContent = pollWall ? "🔑 Log in again" : "↻ Reload app";
}

/* ---------- workspaces ---------- */
let wsCatalog = [], currentWs = "";

function shortWs(p) { return (p || "").replace(/^C:\\Projects\\?/i, ""); }

async function loadWorkspaces() {
  try {
    const w = await (await fetch("api/workspaces")).json();
    wsCatalog = w.workspaces || [];
    currentWs = w.current || "";
    wsBtn.textContent = shortWs(currentWs) || "Workspace…";
  } catch (_) { /* offline blip */ }
}

async function selectWorkspace(path) {
  await fetch("api/workspace", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  currentWs = path;
  wsBtn.textContent = shortWs(path);
  resetChatView();
  pollState();
}

/* ---------- send + job poll ---------- */
/* ---------- composer overlay ---------- */
/* draft.value stays the single source of truth — the composer mirrors it
   while open so live transcription lands in the big box too. */
function syncComposer() {
  if (!composerSheet.hidden && composerText.value !== draft.value)
    composerText.value = draft.value;
}

function openComposer(focusText) {
  composerText.value = draft.value;
  composerSheet.hidden = false;
  paintComposerState();
  /* Field-tap open: move focus into the big box so typing lands there.
     Mic-triggered open skips this — popping the keyboard mid-dictation
     can steal the audio session on some phones. */
  if (focusText) composerText.focus();
}

function closeComposer() {
  if (composerSheet.hidden) return;
  draft.value = composerText.value;
  composerSheet.hidden = true;
}

function paintComposerState() {
  if (composerSheet.hidden) return;
  const hot = listening || restartPending;
  composerState.innerHTML = finishing
    ? '<span class="spin">●</span> Finishing transcript…'
    : hot ? "Listening…" : "Transcript";
  composerMic.classList.toggle("finishing", finishing);
  composerMic.classList.toggle("on", hot);   // same red the dock mic wears live
  composerMic.textContent = finishing
    ? "Finishing…"
    : (listening || wantListening) ? "■ Stop mic" : "🎙 Start mic";
  composerText.classList.toggle("listening", hot);
}

/* Mic hot: don't fire the text out immediately — stop() still has
   spoken words buffered that flush into the draft over the next
   moments. Defer the send until onend so the tail isn't cut off (the
   message IS what you said, not what was in the box at tap time).
   With re-mic on the session ends but stays armed — onend re-arms it,
   so continuous listening survives the send. */
let sendAfterFlush = false;
let flushChat = "";   // chat the parked send belongs to — pinned at tap time

async function send(text, flushed) {
  await settleAttachments();
  text = (text || "").trim();
  if (!text && !pendingAttachments.some((a) => a.id)) return;
  sendAfterFlush = false; // an explicit send disarms any parked one — no double-fire
  if (!flushed && (listening || finishing)) {
    sendAfterFlush = true;
    flushChat = chatId;
    /* Seed base with the intended text so the flushing tail lands AFTER
       it — the draft keeps growing to "text + tail" and the parked send
       fires the whole thing. (Covers the voice trigger too: its text is
       draft-minus-trigger, which the box no longer shows.) */
    if (rec) rec.base = text + " ";
    if (remic) {
      clearTimeout(startTimer);
      restartPending = false;
      /* The session is ending — show "Finishing transcript…", not
         "Listening". (listening stays true only until onend otherwise,
         which masked the finishing state for the whole flush.) */
      listening = false;
      if (rec) { finishing = true; try { rec.stop(); } catch (_) {} }
      paintMicUI();
    } else {
      stopMic(); // finishing shows while the tail words land
    }
    /* onend is the real "transcription done" signal — stop() keeps
       delivering final words for a speech backlog that can run ~a
       minute on Android, so the wait must outlive it or the send fires
       mid-sentence and the tail lands in the draft (or another chat).
       90s matches stopMic's wedged-recognizer failsafe. */
    setTimeout(() => {
      if (sendAfterFlush) fireFlushedSend();
    }, 90000);
    beepContext(); // prime inside the tap gesture so the beep isn't blocked
    xlog("send parked — flushing transcript");
    return;
  }
  /* Send owns the draft from here — park the composer sheet. In the
     deferred path above it stays open so "Finishing transcript…" and
     the completed text are visible through the beep, then this line
     closes it when the send actually fires. Clearing a live session's
     base keeps already-sent text from resurrecting into the next
     draft on the next onresult — and sealing it keeps the still-
     flushing tail from refilling the box after the message is gone. */
  const sendAttachmentItems = pendingAttachments.filter((a) => a.id);
  pendingAttachments = pendingAttachments.filter((a) => !a.id);
  renderAttachStrips();
  const attachmentPayload = sendAttachmentItems.map((a) => ({ id: a.id, name: a.name }));
  composerSheet.hidden = true;
  draft.value = "";
  stashDraft();
  /* Seal THIS session instance (token, not the object — the re-mic
     restart reuses the same recognizer, so a plain flag would mute the
     fresh session too). Late flush words can't refill the draft. */
  if (rec) { rec.base = ""; rec.sealedToken = rec.token || 0; }
  syncComposer();
  /* A parked send belongs to the chat it was tapped in — pin it so a
     mid-flush chat switch can't reroute the message. */
  const sendChat = flushed && flushChat ? flushChat : chatId;
  flushChat = "";
  let r;
  try {
    r = checkWall(await fetch("api/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      /* interrupt:true — Devin-Desktop semantics: a send mid-turn takes
         over (this chat's running work is cancelled, same session
         resumes). Other chats' jobs are untouched. */
      body: JSON.stringify({ text, chat: sendChat, interrupt: true, attachments: attachmentPayload, voicemode: voiceMode }),
      redirect: "manual",
    }));
  } catch (e) {
    /* Bridge down or sign-in wall — don't eat the message or images: put them back. */
    if (!draft.value) { draft.value = text; stashDraft(); }
    pendingAttachments = sendAttachmentItems.concat(pendingAttachments);
    renderAttachStrips();
    if (e && e.accessWall) {
      pollWall = true;
      bridgeDown = true;
      if (!downSince) downSince = Date.now();
      probAutoOpened = true;
      setStatus(lastStatus);
      sysBubble("Sign-in expired — the message didn't go through. Tap the red bar.", true);
      openProblemSheet();
    } else {
      if (e && e.httpStatus) pollErrStatus = e.httpStatus;
      sysBubble("Send failed — " +
        (e && e.httpStatus ? "portal answered HTTP " + e.httpStatus + "."
                           : "can't reach the bridge."), true);
      setStatus(lastStatus);
    }
    return;
  }
  if (!r.ok) return;
  const { job_id } = await r.json();
  if (job_id) liveJobs.add(job_id);
  pollState();
  pollJob(job_id);
}

/* The parked send resolves here: the tail words are in the draft, so
   the beep says "transcript complete" while the finished text is still
   on the page — then the send switches over a beat later. Reading
   draft.value at fire time also picks up words spoken during the hold,
   so everything you said lands in the message. */
function fireFlushedSend() {
  sendAfterFlush = false;
  flushBeep();
  setTimeout(() => send(draft.value, true), 700);
}

/* Audible "transcript complete" — a short tone, not a voice reply, so
   it plays even when speech output is muted. The AudioContext must be
   created/resumed inside a user gesture (autoplay policy), so send()'s
   tap path primes it — by the time the flush finishes the ctx is live
   and the async beep actually sounds. */
let beepCtx = null;
function beepContext() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!beepCtx) beepCtx = new AC();
    if (beepCtx.state === "suspended") beepCtx.resume().catch(() => {});
    return beepCtx;
  } catch (_) { return null; }
}
function flushBeep() {
  const ctx = beepContext();
  if (!ctx) return;
  try {
    const t = ctx.currentTime + 0.01;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(880, t);
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.32);
  } catch (_) {}
}

/* Chime sound catalog — every tone is synthesized on the shared beep
   AudioContext (no system/phone sounds), so previews work anywhere.
   Note tuple: [freq Hz, start offset s, dur s, waveform, peak gain,
   optional end freq for a pitch slide]. */
const CHIME_SOUNDS = [
  { key: "classic", name: "Classic",
    hint: "Two soft notes — the original",
    notes: [[659.25, 0, .4, "sine", .18], [880, .14, .4, "sine", .18]] },
  { key: "rise", name: "Rise",
    hint: "Bright ascending arpeggio",
    notes: [[523.25, 0, .3, "triangle", .16], [659.25, .09, .3, "triangle", .16],
            [783.99, .18, .38, "triangle", .16]] },
  { key: "bell", name: "Bell",
    hint: "One warm bell tone",
    notes: [[987.77, 0, .9, "sine", .2], [1975.5, 0, .5, "sine", .05]] },
  { key: "marimba", name: "Marimba",
    hint: "Quick wooden notes",
    notes: [[523.25, 0, .14, "triangle", .2], [659.25, .08, .14, "triangle", .2],
            [783.99, .16, .2, "triangle", .2]] },
  { key: "blip", name: "Blip",
    hint: "Two short notification pips",
    notes: [[987.77, 0, .12, "sine", .2], [987.77, .18, .12, "sine", .2]] },
  { key: "fanfare", name: "Fanfare",
    hint: "Four-note victory run",
    notes: [[523.25, 0, .22, "triangle", .17], [659.25, .11, .22, "triangle", .17],
            [783.99, .22, .22, "triangle", .17], [1046.5, .33, .5, "triangle", .17]] },
  { key: "downward", name: "Downward",
    hint: "Gentle two-note descent",
    notes: [[880, 0, .45, "sine", .18], [659.25, .16, .5, "sine", .18]] },
  { key: "bubble", name: "Bubble",
    hint: "Playful rising chirp",
    notes: [[659.25, 0, .16, "sine", .2, 1318.5], [1318.5, .18, .16, "sine", .2, 659.25]] },
  { key: "knock", name: "Knock",
    hint: "Two soft woodblock taps",
    notes: [[196, 0, .07, "triangle", .3], [196, .13, .09, "triangle", .3]] },
  { key: "sparkle", name: "Sparkle",
    hint: "High shimmering run",
    notes: [[1046.5, 0, .22, "sine", .14], [1318.5, .06, .22, "sine", .14],
            [1568, .12, .22, "sine", .14], [2093, .18, .3, "sine", .14]] },
];

function playChimeNotes(notes) {
  const ctx = beepContext();
  if (!ctx || !notes) return;
  try {
    const t0 = ctx.currentTime + 0.02;
    notes.forEach((n) => {
      const [f, dt, d, type, v, f2] = n;
      const t = t0 + dt;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(v || 0.18, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t);
      o.stop(t + d + 0.02);
    });
  } catch (_) {}
}

/* "Done" chime — whichever synthesized tone is picked in Settings →
   Chime sound. Plays on the shared beep AudioContext, so it sounds even
   when voice output is muted. */
function playDoneChime() {
  const s = CHIME_SOUNDS.find((x) => x.key === chimeSound) || CHIME_SOUNDS[0];
  playChimeNotes(s.notes);
}

function maybeDoneChime() {
  if (Date.now() < chimeSuppressUntil) { chimeSuppressUntil = 0; return; }
  if (!chimeOn || document.hidden) return;
  playDoneChime();
}

/* Autoplay policy: an AudioContext may only start inside a user gesture.
   Prime it on the first real touch/click anywhere so the transcript-
   complete beep also sounds when the send was fired by voice ("send
   it" runs outside any gesture and would otherwise stay silent). */
["pointerdown", "touchend"].forEach((ev) =>
  document.addEventListener(ev, () => { beepContext(); primeSpeech(); }, { passive: true })
);

/* Speech output has the same gesture gate: Android Chrome queues
   utterances silently until the first real tap, then dumps them all at
   once. Priming resumes a stuck queue, and flushes a reply we held back
   because the page had never been touched. */
function primeSpeech() {
  try { speechSynthesis.resume(); } catch (_) {}
  if (pendingSpeech) {
    const t = pendingSpeech;
    pendingSpeech = "";
    speak(t);
  }
}

/* Chrome can also pause the synthesis queue mid-utterance for good —
   a cheap nudge keeps long replies from dying silently. A pending-but-
   not-speaking queue that survives two checks is logged as stuck so
   bridge.log can show the platform truly isn't playing. */
let ttsStuckLogged = false;
setInterval(() => {
  try {
    if (speechSynthesis.paused) {
      speechSynthesis.resume();
      xlog("tts watchdog: resumed paused queue");
    }
    if (speechSynthesis.pending && !speechSynthesis.speaking && !speechSynthesis.paused && !speechPaused) {
      if (!ttsStuckLogged) { ttsStuckLogged = true; xlog("tts stuck: utterance pending, engine not speaking"); }
    } else ttsStuckLogged = false;
  } catch (_) {}
}, 1500);

async function pollJob(jid) {
  /* One loop per job — a resume kick must not stack a second poller. */
  if (jobPolling.has(jid)) return;
  jobPolling.add(jid);
  try {
    for (;;) {
      await jobSleep(jid, 2000);
      pollState();
      let j;
      try { j = await (await fetch("api/job/" + jid)).json(); }
      catch (_) { continue; }
      if (j.status === "done") {
        /* The reply belongs to a chat this window isn't showing (switched
           mid-turn, or a second window): no voice, no re-mic beep — just a
           silent note naming where it landed. */
        if (j.chat && chatId && j.chat !== chatId) {
          const row = chatCatalog.find((c) => c.id === j.chat);
          setStatusText("Reply landed in " + ((row && row.title) || j.chat) + ".", 8);
          return;
        }
        const spoken = j.spoken || sanitizeForSpeech(j.text || "");
        xlog("job done: reply=" + (j.text || "").length + "ch spoken=" +
             (j.spoken ? "tag" : "fallback") + " len=" + spoken.length);
        if (spoken) speak(spoken);
        else afterSpeech();
        return;
      }
      if (j.status === "cancelled") {
        setStatusText("Stopped.");
        return;
      }
      if (j.status === "error") {
        if (!(j.chat && chatId && j.chat !== chatId))
          speak("Sorry, Devin hit an error. " + (j.error || "").slice(0, 160));
        return;
      }
    }
  } finally {
    jobPolling.delete(jid);
    liveJobs.delete(jid);
  }
}

/* ---------- disconnect check ----------
   If the last bubble on screen is YOUR message and no Devin activity is
   showing for this chat, the UI looks dead — even when a turn is quietly
   alive or a send/reply got lost. Every ~45s (and on return to the
   foreground) ask the bridge for ground truth and self-heal: re-attach
   the activity feed, pull in a reply that never displayed, or flag a
   send that never landed. */
let syncNoted = {}; // verdict notes already shown for the current send

async function syncCheck() {
  if (document.hidden || pollWall) return;
  if (!awaitingReply || micHold || !chatId) return;
  let d;
  try { d = await (await fetch("api/sync-check?chat_id=" + chatId)).json(); }
  catch (_) { return; }
  if (!d || !d.awaiting || (d.chat && d.chat !== chatId)) return;
  const noted = syncNoted;
  if (d.verdict === "working") {
    /* Devin's turn is still alive — bring the feed/status back. */
    pollState();
    if (d.job_id && !liveJobs.has(d.job_id)) {
      liveJobs.add(d.job_id);
      pollJob(d.job_id);
    }
    if (!noted.working) {
      noted.working = true;
      setStatusText("Devin is still working — reconnecting.", 8);
    }
  } else if (d.verdict === "recovered" && d.msg) {
    pollState(); // renders the persisted "retrieved reply" note + reply
    setStatusText("Devin's reply caught up.", 8);
    speak("Devin's reply came through.");
  } else if (d.verdict === "unreceived" && !noted.unreceived) {
    noted.unreceived = true;
    pollState(); // renders the persisted warn note
    setStatusText("That last message may not have reached Devin.", 10);
  } else if (d.verdict === "waiting" && !noted.waiting) {
    noted.waiting = true;
    setStatusText("Still waiting on Devin — checking in the background.", 8);
  }
}
setInterval(syncCheck, 45000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) setTimeout(syncCheck, 3000);
});

/* ---------- speech out ---------- */
function sanitizeForSpeech(text) {
  let t = (text || "")
    .replace(/```[\s\S]*?```/g, " code block — details are in the chat. ")
    .replace(/`[^`]*`/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/(?:[A-Za-z]:)?[\\/][\w\-\\/\.]+/g, " ")
    .replace(/((?:^|\n)\|[^\n]+\|(?=\n|$))+/g, " table — details are in the chat. ")
    .replace(/[*_#>~|]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  const words = t.split(" ");
  if (words.length > 300) t = words.slice(0, 300).join(" ") + ". Details are in the chat.";
  return t;
}

let pendingSpeech = ""; // reply held back until the page sees a user gesture
let speechActive = false; // true for the life of an utterance — keeps the mic shut
let speechQueue = [];     // sentence chunks — instant pause + sentence replay
let speechIdx = 0;
let speechGen = 0;        // bumps each session — stale chunk callbacks can't kill a new readout
let speechPaused = false;

/* Split the reply into per-sentence chunks. Pause = cancel mid-sentence
   (instant silence — no relying on Android's flaky pause()); resume =
   replay the interrupted sentence so the listener catches missed words.
   Long chunks split at commas/space so nothing reads as a wall. */
function chunkForSpeech(text) {
  const parts = String(text).match(/[^.!?;:\n]+[.!?;:]*/g) || [String(text)];
  const out = [];
  for (let p of parts) {
    p = p.trim(); if (!p) continue;
    while (p.length > 220) {
      let cut = p.lastIndexOf(",", 220);
      if (cut < 60) cut = p.lastIndexOf(" ", 220);
      if (cut < 60) cut = 220;
      out.push(p.slice(0, cut + 1).trim());
      p = p.slice(cut + 1).trim();
    }
    if (p) out.push(p);
  }
  return out;
}

function paintSpeakPill() {
  speakPill.hidden = !speechActive;
  /* Android turns ⏸/▶ glyphs into yellow emoji no matter what we set —
     so the symbols are drawn with CSS shapes instead: two bars = pause,
     a triangle = play. Always the pill's color, on every platform. */
  speakPill.innerHTML = speechPaused
    ? '<span style="display:inline-block;width:0;height:0;margin-left:4px;border-top:10px solid transparent;border-bottom:10px solid transparent;border-left:15px solid #dbe4ff"></span>'
    : '<span style="display:inline-flex;gap:6px"><i style="width:6px;height:18px;background:#dbe4ff;border-radius:1px"></i><i style="width:6px;height:18px;background:#dbe4ff;border-radius:1px"></i></span>';
  speakPill.title = speechPaused ? "Resume readout" : "Pause readout";
  speakPill.classList.toggle("paused", speechPaused);
}
/* Drag the pill anywhere — same pattern as the activity bubble head.
   Position persists per-device in dvb_speakpos. */
let speakPos = JSON.parse(localStorage.getItem("dvb_speakpos") || "null");
let spDrag = null, spSuppressClick = false;
function placeSpeakPill() {
  if (!speakPos) return;
  speakPill.style.left = speakPos.x + "px";
  speakPill.style.top = speakPos.y + "px";
  speakPill.style.right = "auto";
}
placeSpeakPill();
speakPill.addEventListener("pointerdown", (e) => {
  spDrag = { x: e.clientX, y: e.clientY, ox: speakPill.offsetLeft, oy: speakPill.offsetTop, moved: false };
  speakPill.setPointerCapture(e.pointerId);
});
speakPill.addEventListener("pointermove", (e) => {
  if (!spDrag) return;
  const dx = e.clientX - spDrag.x, dy = e.clientY - spDrag.y;
  if (Math.abs(dx) + Math.abs(dy) > 6) spDrag.moved = true;
  if (!spDrag.moved) return;
  const x = Math.min(Math.max(4, spDrag.ox + dx), innerWidth - speakPill.offsetWidth - 4);
  const y = Math.min(Math.max(4, spDrag.oy + dy), innerHeight - speakPill.offsetHeight - 4);
  speakPill.style.left = x + "px"; speakPill.style.top = y + "px"; speakPill.style.right = "auto";
});
speakPill.addEventListener("pointerup", () => {
  if (spDrag && spDrag.moved) {
    speakPos = { x: speakPill.offsetLeft, y: speakPill.offsetTop };
    localStorage.setItem("dvb_speakpos", JSON.stringify(speakPos));
    spSuppressClick = true; // a drag must not also toggle pause
    setTimeout(() => { spSuppressClick = false; }, 0);
  }
  spDrag = null;
});

speakPill.onclick = () => {
  if (spSuppressClick || !speechActive) return;
  if (speechPaused) {
    speechPaused = false;
    paintSpeakPill();
    /* Android Chrome wedges its TTS queue after a mid-utterance cancel() —
       resume() clears the stuck state, and the speak-after-cancel needs the
       same beat the main speak() path uses, or the replay gets eaten. */
    try { speechSynthesis.cancel(); speechSynthesis.resume(); } catch (_) {}
    setTimeout(() => {
      if (speechActive && !speechPaused) playSpeechChunk(); // replay the sentence that was cut off
    }, 150);
  } else {
    speechPaused = true;
    speechSynthesis.cancel(); // instant silence mid-sentence
    try { speechSynthesis.resume(); } catch (_) {} // clear the wedge cancel() leaves behind
    paintSpeakPill();
    xlog("speak: paused at chunk " + (speechIdx + 1) + "/" + speechQueue.length);
  }
};

function playSpeechChunk() {
  const i = speechIdx;
  const gen = speechGen;
  const u = new SpeechSynthesisUtterance(speechQueue[i]);
  u.rate = 1.02;
  let started = false, retried = false;
  u.onstart = () => { started = true; xlog("speak: chunk " + (i + 1) + "/" + speechQueue.length); };
  u.onend = () => {
    if (gen !== speechGen || speechPaused || !speechActive) return;
    speechIdx++;
    if (speechIdx < speechQueue.length) playSpeechChunk();
    else endSpeech("utterance ended");
  };
  u.onerror = (e) => {
    if (gen !== speechGen || speechPaused) return;
    endSpeech("utterance error " + (e.error || "?"));
  };
  speechSynthesis.speak(u);
  /* A wedged engine accepts speak() but never fires onstart — re-issue the
     chunk once rather than sitting silent forever. */
  setTimeout(() => {
    if (started || retried || gen !== speechGen || !speechActive || speechPaused || speechIdx !== i) return;
    retried = true;
    xlog("speak: chunk " + (i + 1) + " stuck — re-issuing");
    try { speechSynthesis.cancel(); speechSynthesis.resume(); } catch (_) {}
    setTimeout(() => {
      if (gen === speechGen && speechActive && !speechPaused && speechIdx === i) playSpeechChunk();
    }, 150);
  }, 1500);
}

function endSpeech(why) {
  speechGen++;
  speechActive = false; speechPaused = false; speechQueue = [];
  paintSpeakPill();
  xlog("speak: " + why);
  afterSpeech();
}

/* Kill all playback state — mute-off, stop-all, hidden, chat switch. */
function stopSpeech() {
  speechGen++;
  try { speechSynthesis.cancel(); speechSynthesis.resume(); } catch (_) {}
  speechActive = false; speechPaused = false; speechQueue = []; pendingSpeech = "";
  paintSpeakPill();
}

function speak(text) {
  lastSpoken = text;
  /* Diagnose in bridge.log: every gate's state at the moment speech was
     requested, then the utterance lifecycle. Silent replies have to
     leave a trace. */
  const ua = navigator.userActivation ? navigator.userActivation.hasBeenActive : "?";
  xlog("speak: voice=" + voiceOn + " hid=" + document.hidden + " ua=" + ua +
       " rec=" + (rec ? "live" : "off") +
       " ss[spk=" + speechSynthesis.speaking + " pend=" + speechSynthesis.pending +
       " paus=" + speechSynthesis.paused + "] len=" + (text || "").length);
  /* A hidden window never talks — with two chats open, the backgrounded
     one was reading its replies over whatever you were looking at. */
  if (!voiceOn || document.hidden) { afterSpeech(); return; }
  /* No gesture yet (fresh load, reply beat the first tap): the utterance
     would queue silently, so hold it — the touch primer flushes it. */
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    pendingSpeech = text;
    setStatusText("Reply ready — tap anywhere to hear it.", 10);
    return;
  }
  /* Android suppresses TTS entirely while SpeechRecognition holds the
     mic — the utterance fires start/end events with zero audio (the
     "silent playback" the log showed). Abort any live session and keep
     the mic shut for the utterance's whole life; rec.onend's restart
     is gated on speechActive, and afterSpeech re-mics if wanted. */
  if (rec) { try { rec.abort(); } catch (_) {} }
  speechQueue = chunkForSpeech(text);
  speechIdx = 0; speechPaused = false;
  speechGen++;
  speechActive = true;
  paintSpeakPill();
  try {
    speechSynthesis.cancel();
    /* Chrome can eat an utterance queued in the same tick as cancel() —
       a beat between them keeps the new one audible. */
    setTimeout(() => {
      try {
        playSpeechChunk();
        /* Belt-and-suspenders for engines that accept the utterance but
           sit paused — if it hasn't started in a beat, nudge once. */
        setTimeout(() => {
          try {
            if (speechSynthesis.pending && !speechSynthesis.speaking && !speechPaused) {
              speechSynthesis.resume();
              xlog("speak: nudged pending queue");
            }
          } catch (_) {}
        }, 800);
      } catch (e) { endSpeech("throw " + e); }
    }, 60);
  } catch (e) { endSpeech("throw " + e); }
}

function afterSpeech() {
  if (wantListening && remic) startMic();
}

/* ---------- speech in ---------- */
const TRIGGERS = ["send it", "slash send", "over"];

function stripTrigger(t) {
  let s = t.trim().replace(/[.!?,;:]+$/, "");
  for (const tr of TRIGGERS) {
    if (s.toLowerCase().endsWith(tr)) {
      return s.slice(0, s.length - tr.length).trim().replace(/[.!?,;:]+$/, "");
    }
  }
  return null;
}

/* continuous=true holds the session open through pauses instead of ending
   after every utterance — single-shot on Android made the mic audibly
   click off/on on each restart. If a session still ends early, the onend
   restart loop below degrades to the same behavior. */
const STANDALONE_PWA =
  (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
  navigator.standalone === true;

let startTimer = null;   // watchdog: start() that never reaches onstart
let restartPending = false; // session ended, auto-restart scheduled
let finishing = false;   // stop() called — final words still transcribing
let netErrStreak = 0;    // consecutive 'network' speech errors without a start

/* Phone-side diagnostics land in bridge.log so we can see what an
   installed PWA actually did instead of guessing. */
function xlog(line) {
  try {
    fetch("api/client-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      /* ISO stamp — without it bridge.log can't show how long a
         transcript flush or a turn actually took. */
      body: JSON.stringify({ line: new Date().toISOString() + " " + String(line).slice(0, 260) }),
    }).catch(() => {});
  } catch (_) {}
}

/* Boot-time integrity check: hash every asset as delivered and compare to
   the server's manifest, and verify the ?v= pins in the loaded DOM match
   the build. Either failure mode (stale index.html handing out old pins,
   or a cache serving old bytes) gets named here instead of shipping a
   silently old UI. Result lands in bridge.log via client-log — diagnostic
   for the bridge operator, not UI text. */
async function verifyAssets() {
  try {
    const man = await (await fetch("api/ui_manifest")).json();
    const bad = [];
    document.querySelectorAll('link[href*="?v="], script[src*="?v="]').forEach((el) => {
      const m = (el.href || el.src).match(/static\/([^?"']+)\?v=(\d+)/);
      if (m && man.version && m[2] !== man.version) bad.push(m[1] + " pinned v" + m[2]);
    });
    for (const name of Object.keys(man.files)) {
      /* index.html/sw.js bodies are re-stamped per request; their
         delivered pins were already covered by the DOM check above. */
      if (name === "index.html" || name === "sw.js") continue;
      const buf = await (await fetch("static/" + name)).arrayBuffer();
      const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))]
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      if (hex !== man.files[name].sha256) bad.push(name + " hash mismatch");
    }
    xlog(bad.length
      ? "asset-check STALE: " + bad.join(", ")
      : "asset-check ok v" + man.version);
  } catch (e) {
    xlog("asset-check failed: " + e);
  }
}

function speechErrorText(err) {
  switch (err) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone is blocked — allow mic access for this app (Settings → Apps → DevChat → Permissions), then tap again.";
    case "audio-capture":
      return "No working microphone found on this phone.";
    case "network":
      return "Speech service needs the network — check the connection.";
    case "language-not-supported":
      return "Speech language isn't supported on this browser.";
    default:
      return "Mic error: " + err;
  }
}

function startMic() {
  /* Hidden windows keep their armed intent but must not grab the phone's
     single mic — visibilitychange restarts us when we're back in front. */
  if (document.hidden) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { micFail("No speech recognition on this browser."); return; }
  /* No getUserMedia preflight at all: on Android the mic is single-client,
     so a parallel gUM acquire can steal the audio session out from under
     SpeechRecognition (observed live: onstart → aborted). Site mic state
     still shows in the tap log line via permissions.query. */
  beginRecognition(SR);
}

function beginRecognition(SR) {
  finishing = false;
  if (rec) { try { rec.stop(); } catch (_) {} rec = null; }
  const r = (rec = new SR());
  rec.lang = "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  /* base lives on the recognizer so send() can seed or clear it from
     outside — a parked send extends it, and a fired send must keep its
     text from resurrecting into the next draft on the next onresult. */
  r.base = draft.value ? draft.value + " " : "";
  rec.onstart = () => {
    clearTimeout(startTimer);
    listening = true;
    netErrStreak = 0;
    xlog("rec onstart");
    paintMicUI();
  };
  rec.onresult = (e) => {
    /* Ignore a superseded recognizer, and ignore this session instance
       once its send has fired — words still flushing out belong to the
       sent message, not the next draft. A re-mic restart bumps the
       token, so fresh dictation is never muted by the seal. */
    if (rec !== r) return;
    if (r.sealedToken != null && r.sealedToken === (r.token || 0)) return;
    let final = "", interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) final += res[0].transcript;
      else interim += res[0].transcript;
    }
    if (interim) draft.value = r.base + final + interim;
    if (final) {
      const whole = (r.base + final).trim();
      const cut = stripTrigger(whole);
      if (cut !== null) {
        r.base = "";
        send(cut);
      } else {
        r.base = whole + " ";
        draft.value = r.base;
      }
    }
    syncComposer();
  };
  rec.onend = () => {
    if (rec !== r) return; // superseded by a newer recognizer — ignore
    listening = false;
    xlog("rec onend want=" + wantListening + " hold=" + micHold + " busy=" + working);
    /* Hold "Finishing transcript…" a beat when the session ends almost
       instantly — the same-frame flip back to gray reads as broken. */
    if (finishing) setTimeout(() => { finishing = false; paintMicUI(); }, 800);
    else finishing = false;
    /* A send was parked on this flush — the tail words are in the draft
       now; beep + hold a beat, then fire it out complete. */
    if (sendAfterFlush) fireFlushedSend();
    if (wantListening && !micHold && !document.hidden && !speechActive) {
      restartPending = true;
      setTimeout(() => {
        if (wantListening && rec === r && !micHold && !document.hidden && !speechActive) tryStart();
        else restartPending = false;
        paintMicUI();
      }, 100);
    } else if (wantListening && !remic) {
      /* armed but no re-mic after reply — this was the last session. */
      wantListening = false;
    }
    paintMicUI();
  };
  rec.onerror = (e) => {
    const err = (e && e.error) || "";
    xlog("rec error: " + (err || "unknown"));
    /* no-speech/aborted are routine — onend drives the restart.
       'network' is often transient on phones — retry a few times before
       giving up so one blip doesn't disarm the mic. */
    if (err === "no-speech" || err === "aborted") return;
    if (err === "network") {
      if (++netErrStreak >= 3) micFail(speechErrorText(err));
      return;
    }
    micFail(speechErrorText(err || "unknown"));
  };
  tryStart();
}

function tryStart() {
  restartPending = false;
  if (!rec) return;
  /* Each start() is a new session instance — bump the token so a seal
     left by a just-fired send can't mute the restarted session. */
  rec.token = (rec.token || 0) + 1;
  try { rec.start(); xlog("rec start() ok"); }
  catch (e) { xlog("rec start() threw: " + ((e && e.name) || e)); }
  clearTimeout(startTimer);
  /* If start() never reaches onstart (silent stall), surface it instead of
     leaving a dead "listening" button. */
  startTimer = setTimeout(() => {
    if (rec && wantListening && !listening)
      micFail(
        "Microphone didn't start — check mic access and tap again " +
          "(or use your keyboard's mic in the text box)."
      );
  }, 4000);
}

/* Mic UI is derived from state, never set optimistically: listening
   (onstart fired, session live) or restartPending (between auto-restart
   sessions — still effectively listening). Armed but cold shows
   "Starting mic…", or "Mic paused" while Devin works. */
/* Devin-Desktop style: the DOCK send button is an up-arrow that morphs
   into a stop button while THIS chat has a queued/running turn
   (micHold) — tapping it stops just this chat's work. The composer
   send never morphs: inside the dictation sheet ↑ always sends and the
   job queues behind the running one. Other chats' work doesn't morph
   the dock button either — their jobs just queue behind. */
function paintSendButtons() {
  sendBtn.textContent = micHold ? "■" : "↑";
  sendBtn.classList.toggle("stop", micHold);
  sendBtn.title = micHold ? "Stop this chat's Devin work" : "Send";
}

function paintMicUI() {
  const hot = listening || restartPending;
  micBtn.classList.toggle("on", hot);
  micBtn.setAttribute("aria-pressed", wantListening ? "true" : "false");
  micBtn.classList.toggle("finishing", finishing);
  micLabel.textContent = hot
    ? "Listening — tap to stop"
    : finishing
    ? "Finishing transcript…"
    : wantListening
    ? micHold ? "Mic paused — tap to stop" : "Starting mic…"
    : "Start listening";
  draft.classList.toggle("listening", hot);
  draft.placeholder = hot ? "Listening… say “send it” to send" : "Type or edit";
  paintComposerState();
  paintSendButtons();
}

function stopMic() {
  wantListening = false;
  listening = false;
  restartPending = false;
  clearTimeout(startTimer);
  if (rec) {
    /* Keep rec alive so onend still fires: stop() flushes the last words
       into the draft first, so the button circles "finishing" until the
       session truly ends, then settles to idle. */
    finishing = true;
    try { rec.stop(); } catch (_) {}
    /* If onend never lands, don't leave the button spinning forever —
       but a buffered speech backlog can flush for ~a minute, so the
       failsafe has to outlive it (90s), not guess at 3s. */
    setTimeout(() => {
      if (finishing) { finishing = false; rec = null; paintMicUI(); }
    }, 90000);
  }
  paintMicUI();
}

function micFail(msg) {
  wantListening = false;
  listening = false;
  finishing = false;
  restartPending = false;
  clearTimeout(startTimer);
  if (rec) { try { rec.abort(); } catch (_) {} rec = null; }
  paintMicUI();
  setStatusText(msg, 10);
  sysBubble(msg);
  xlog("micFail: " + msg);
}

/* Mic failures are too important for the small status line alone — drop a
   visible bubble in the transcript like the "■ Stopped." markers.
   warn=true marks outage/send-failure noise: those erase themselves when
   the bridge heals or when the first good poll lands after a resume, so
   a background blip never leaves "something didn't happen" messages. */
function sysBubble(text, warn) {
  const div = document.createElement("div");
  div.className = "msg sys" + (warn ? " sys-warn" : "");
  if (warn) div.dataset.hid = document.hidden ? "1" : "";
  div.textContent = "⚠ " + text;
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

function setStatusText(t, holdSec) {
  statusNote = t ? { text: t, until: Date.now() + (holdSec || 6) * 1000 } : null;
  setStatus(lastStatus);
}

/* ---------- wiring ---------- */
/* Activity bubble head — tap folds/unfolds the step list (also reopens
   the "✓ Done" summary to review what the turn did); drag parks the
   card anywhere; double-tap snaps it back to the dock. */
let actLastTap = 0;
actBubbleHead.onclick = () => {
  if (actSuppressClick) return;
  const now = Date.now();
  if (now - actLastTap < 400) {
    actLastTap = 0;
    actResetPos();
    return;
  }
  actLastTap = now;
  actSetOpen(!actExpanded);
};
actBubbleHead.addEventListener("pointerdown", (e) => {
  actSuppressClick = false;
  actDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false };
});
window.addEventListener("pointermove", actDragMove);
window.addEventListener("pointerup", actDragEnd);
window.addEventListener("pointercancel", actDragEnd);

/* Corner grip — drag resizes the card (width + height); the step list
   stretches to fill it. Persists per-device in dvb_actsize. */
let actResize = null;
actBubbleGrip.addEventListener("pointerdown", (e) => {
  if (e.button != null && e.button !== 0) return;
  const r = actBubble.getBoundingClientRect();
  actResize = { id: e.pointerId, w0: r.width, h0: r.height, x0: e.clientX, y0: e.clientY };
  actSuppressClick = true;
  try { actBubbleGrip.setPointerCapture(e.pointerId); } catch (err) {}
  e.preventDefault();
  e.stopPropagation();
});
function actResizeMove(e) {
  if (!actResize || e.pointerId !== actResize.id) return;
  actSize = actClampSize(actResize.w0 + (e.clientX - actResize.x0), actResize.h0 + (e.clientY - actResize.y0));
  actApplySize();
}
function actResizeEnd(e) {
  if (!actResize || e.pointerId !== actResize.id) return;
  actResize = null;
  try { localStorage.setItem("dvb_actsize", JSON.stringify(actSize)); } catch (err) {}
}
window.addEventListener("pointermove", actResizeMove);
window.addEventListener("pointerup", actResizeEnd);
window.addEventListener("pointercancel", actResizeEnd);

micBtn.onclick = () => {
  if (listening || wantListening) { xlog("mic stop tap"); stopMic(); return; }
  wantListening = true;
  /* version + host tags prove which app.js and which origin the client
     actually loaded (PWA permission is per-origin). */
  xlog("mic tap v" + APP_VERSION + " standalone=" + STANDALONE_PWA + " host=" + location.host);
  if (navigator.permissions && navigator.permissions.query)
    navigator.permissions.query({ name: "microphone" }).then(
      (p) => xlog("mic permission state: " + p.state),
      () => xlog("mic permission query failed")
    );
  paintMicUI();
  startMic();
  openComposer();
};

/* One stop path shared by ■ Stop all and the send button's stop morph.
   scopeChat narrows it to that chat's jobs (the morph); omitted = every
   queued/running turn — the panic path. Always POSTs (idempotent),
   never a silent no-op. */
async function stopDevin(scopeChat) {
  stopSpeech();
  /* The killed job's pending→idle transition would look like "done" —
   * suppress the chime for a bit so a manual stop stays silent. */
  chimeSuppressUntil = Date.now() + 15000;
  /* Always POST — api/stop is idempotent (stopped:0 when idle), and a tap
     must never be a silent no-op even if the client state is stale. */
  setStatusText("Stopping Devin…");
  try {
    const url = scopeChat
      ? "api/stop?chat=" + encodeURIComponent(scopeChat)
      : "api/stop";
    const r = await fetch(url, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setStatusText(
      j.stopped
        ? j.chat ? "Stopped this chat." : "Stopped everything."
        : "Nothing running to stop.");
  } catch (_) {
    setStatusText("Could not reach the bridge to stop Devin.");
  }
  pollState();
  afterSpeech();
}

sendBtn.onclick = () => (micHold ? stopDevin(chatId) : send(draft.value));
draft.addEventListener("keydown", (e) => { if (e.key === "Enter") send(draft.value); });
/* Tapping the field (or starting the mic) opens the big composer so a
   whole spoken statement is visible, not just one line. */
draft.addEventListener("focus", () => openComposer(true));
composerDone.onclick = closeComposer;
/* Clear wipes the staged text everywhere it lives — the big box, the
   dock field, and the recognizer's finalized base — or the next
   transcript result would resurrect it. A parked send is disarmed too:
   cleared text shouldn't still fire. Focus returns to the box only
   when the mic isn't live (keyboard mid-dictation can steal the audio
   session on some phones). */
composerClear.onclick = () => {
  draft.value = "";
  composerText.value = "";
  clearAttachments();
  if (rec) rec.base = "";
  sendAfterFlush = false;
  stashDraft();
  xlog("composer clear");
  if (!listening) composerText.focus();
};
composerMic.onclick = () => micBtn.onclick();
composerSend.onclick = () => {
  /* Always send — even mid-turn the job queues; the ■ stop morph is a
     dock-only affordance (composer covers the dock while it's open). */
  draft.value = composerText.value;
  send(draft.value);
};
composerText.addEventListener("input", () => { draft.value = composerText.value; });
composerSheet.onclick = (e) => { if (e.target === composerSheet) closeComposer(); };

function paintMute() {
  muteL1.textContent = voiceOn ? "🔊 Voice on" : "🔇 Muted";
  muteModeLab.textContent = voiceMode === "summary" ? "Summary" : "Full reply";
  muteModeLab.classList.toggle("dim", !voiceOn);
  muteBtn.setAttribute("aria-pressed", voiceOn ? "false" : "true");
}

/* Readback-style picker — same shared sheet as mode/model/workspace.
   Hold the voice button to open it; the choice rides each send body so
   the bridge appends the matching <spoken> instruction to the prompt. */
function openVoiceModeSheet() {
  openSheet(
    "Voice readback",
    [
      { key: "full", name: "Full reply", hint: "Reads everything, near word-for-word — tables and links become plain English" },
      { key: "summary", name: "Summary", hint: "Main points in a few conversational sentences" },
    ],
    voiceMode,
    (it) => `<span class="pick-name">${esc(it.name)}</span><span class="pick-desc">${esc(it.hint)}</span>`,
    (it) => {
      voiceMode = it.key;
      localStorage.setItem("dvb_voicemode", voiceMode);
      paintMute();
      setStatusText("Readback: " + it.name, 6);
    }
  );
}

let vmHoldT = null, vmHeld = false;
muteBtn.addEventListener("pointerdown", () => {
  vmHeld = false;
  vmHoldT = setTimeout(() => { vmHeld = true; openVoiceModeSheet(); }, 450);
});
["pointerup", "pointercancel", "pointerleave"].forEach((ev) =>
  muteBtn.addEventListener(ev, () => clearTimeout(vmHoldT))
);
muteBtn.onclick = () => {
  if (vmHeld) { vmHeld = false; return; } // hold opened the picker — not a toggle
  voiceOn = !voiceOn;
  localStorage.setItem("dvb_voice", voiceOn ? "on" : "off");
  paintMute();
  if (!voiceOn) stopSpeech();
  else primeSpeech(); // this tap doubles as the TTS unlock gesture
};
paintMute();
paintSendButtons();

/* Wrapped, not bare — onclick would hand the MouseEvent to stopDevin as
   scopeChat and turn the panic button into a broken chat-scoped stop. */
stopSpeakBtn.onclick = () => stopDevin();
replayBtn.onclick = () => { if (lastSpoken) speak(lastSpoken); };

/* Custom always-on scrollbar: Android's overlay thumb fades ~1s after
   scrolling and CSS can't pin it, so the rail is ours — a 10px overlay
   at the chat's right edge, thumb synced to scrollTop. Draggable;
   hidden when the chat fits. Refresh triggers cover every way
   scrollHeight can change: scroll, appended messages, resizes,
   late-loading images, and the font/width steppers. */
function updateChatRail() {
  const over = chat.scrollHeight - chat.clientHeight;
  const show = over > 4;
  chatThumb.style.display = show ? "" : "none";
  if (!show) return;
  const trackH = chatRail.clientHeight;
  const th = Math.max(30, Math.round(trackH * chat.clientHeight / chat.scrollHeight));
  chatThumb.style.height = th + "px";
  const max = Math.max(1, trackH - th);
  chatThumb.style.transform = "translateY(" + ((chat.scrollTop / over) * max) + "px";
}
chat.addEventListener("scroll", updateChatRail, { passive: true });
chat.addEventListener("scroll", sbActivity, { passive: true });
/* Gesture-level activity too — Android can coalesce or delay scroll
   events during momentum, so the raw touch/pointer/wheel stream
   brightens the thumbs directly instead of relying on scroll alone. */
["touchmove", "pointermove", "wheel"].forEach((ev) =>
  document.addEventListener(ev, sbActivity, { passive: true, capture: true }));
/* Code-block copy — one delegated handler; the button copies the sibling
   <code> text, which the browser has already un-escaped back to raw text. */
chat.addEventListener("click", (e) => {
  const btn = e.target.closest(".codecopy");
  if (!btn) return;
  const code = btn.parentElement.querySelector("code");
  if (!code) return;
  const done = () => {
    btn.classList.add("copied");
    setTimeout(() => btn.classList.remove("copied"), 1200);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code.textContent).then(done).catch(() => {});
  } else {
    const ta = document.createElement("textarea");
    ta.value = code.textContent;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    try { if (document.execCommand("copy")) done(); } catch (_) {}
    ta.remove();
  }
});
chat.addEventListener("load", updateChatRail, true); // late images in replies
new ResizeObserver(updateChatRail).observe(chat);    // viewport/keyboard/dock resize
new MutationObserver(updateChatRail).observe(chat, { childList: true }); // msgs append/clear
window.addEventListener("resize", updateChatRail);

/* Thumb drag + track tap — same math as a native bar. */
let railDrag = null;
chatThumb.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  sbActivity();
  chatThumb.setPointerCapture(e.pointerId);
  railDrag = {
    y: e.clientY, top: chat.scrollTop,
    k: (chat.scrollHeight - chat.clientHeight) /
       Math.max(1, chatRail.clientHeight - chatThumb.offsetHeight),
  };
});
chatThumb.addEventListener("pointermove", (e) => {
  if (railDrag) chat.scrollTop = railDrag.top + (e.clientY - railDrag.y) * railDrag.k;
});
const railDragEnd = () => { railDrag = null; };
chatThumb.addEventListener("pointerup", railDragEnd);
chatThumb.addEventListener("pointercancel", railDragEnd);
chatRail.addEventListener("pointerdown", (e) => {
  if (e.target !== chatRail) return;
  const r = chatRail.getBoundingClientRect();
  chat.scrollTop = ((e.clientY - r.top) / r.height) * (chat.scrollHeight - chat.clientHeight);
});
updateChatRail();

/* Horizontal twin: wide-chat mode makes the PAGE the horizontal
   scroller (chat is --chatw wide and overflows the wrap), so this rail
   syncs to the document/body scroller, pinned at the chat's bottom
   edge. Same deal — always on, draggable, tap-track jumps. */
function xScroller() {
  /* body carries overflow-x:auto here (overflow-y:hidden forces the
     other axis to auto), so it — not documentElement — is usually the
     real horizontal scroller. Pick whichever actually overflows. */
  const b = document.body;
  if (b && b.scrollWidth - b.clientWidth > 4) return b;
  return document.scrollingElement || document.documentElement;
}
function updateRailX() {
  const se = xScroller();
  const over = se.scrollWidth - se.clientWidth;
  const show = over > 4;
  chatThumbX.style.display = show ? "" : "none";
  if (!show) return;
  const trackW = chatRailX.clientWidth;
  const tw = Math.max(30, Math.round(trackW * se.clientWidth / se.scrollWidth));
  chatThumbX.style.width = tw + "px";
  const max = Math.max(1, trackW - tw);
  chatThumbX.style.transform = "translateX(" + ((se.scrollLeft / over) * max) + "px";
}
/* Capture phase — viewport scrolls don't bubble. */
document.addEventListener("scroll", updateRailX, true);
document.addEventListener("scroll", sbActivity, true);
window.addEventListener("resize", updateRailX);

let railDragX = null;
chatThumbX.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  sbActivity();
  chatThumbX.setPointerCapture(e.pointerId);
  const se = xScroller();
  railDragX = {
    x: e.clientX, left: se.scrollLeft,
    k: (se.scrollWidth - se.clientWidth) /
       Math.max(1, chatRailX.clientWidth - chatThumbX.offsetWidth),
  };
});
chatThumbX.addEventListener("pointermove", (e) => {
  if (railDragX) {
    const se = xScroller();
    se.scrollLeft = railDragX.left + (e.clientX - railDragX.x) * railDragX.k;
  }
});
const railDragXEnd = () => { railDragX = null; };
chatThumbX.addEventListener("pointerup", railDragXEnd);
chatThumbX.addEventListener("pointercancel", railDragXEnd);
chatRailX.addEventListener("pointerdown", (e) => {
  if (e.target !== chatRailX) return;
  const r = chatRailX.getBoundingClientRect();
  const se = xScroller();
  se.scrollLeft = ((e.clientX - r.left) / r.width) * (se.scrollWidth - se.clientWidth);
});
updateRailX();

/* The rails are position:fixed so wide-chat panning can't slide them
   off-screen — but fixed means they must be told where the chat area
   starts/ends. Recompute whenever the wrap's box could move: resize,
   keyboard (visualViewport), and any wrap resize (status bar toggles,
   font/width steps change content height). */
function placeRails() {
  const r = chatWrap.getBoundingClientRect();
  const bottom = Math.max(0, window.innerHeight - r.bottom);
  chatRail.style.top = r.top + "px";
  chatRail.style.bottom = bottom + "px";
  chatRailX.style.bottom = bottom + "px";
  /* Activity bubble rides the same fixed layer. Dock-pinned default:
     bottom edge just above the horizontal rail, centered on the
     viewport so wide-chat panning can't slide it off-screen. Once it's
     been dragged it keeps its own spot (actPos) — this only re-clamps
     it back on-screen after resizes/rotation. Same for a grip-set size
     (actSize). */
  if (actSize) actApplySize();
  if (actPos) {
    const p = actClampPos(actPos.x, actPos.y);
    actPos = p;
    actBubble.style.left = p.x + "px";
    actBubble.style.top = p.y + "px";
    actBubble.style.bottom = "auto";
    actBubble.style.transform = "none";
  } else {
    actBubble.style.left = "";
    actBubble.style.top = "";
    actBubble.style.bottom = Math.max(0, bottom + 16) + "px";
    actBubble.style.transform = "";
  }
  /* Track height just changed — re-derive thumb size/position. */
  updateChatRail();
  updateRailX();
}
new ResizeObserver(placeRails).observe(chatWrap);
window.addEventListener("resize", placeRails);
if (window.visualViewport) visualViewport.addEventListener("resize", placeRails);
placeRails();

/* Scrollbar prefs (Settings → Scrollbars): "on" keeps both thumbs lit;
   "dim" holds full brightness for sbIdle seconds after the last scroll
   gesture, then drops them to sbDim percent — 0% is effectively hidden
   (the rail still works, there's just nothing to see). Width (6–24px)
   and thumb color are user-picked on the sheet's color chart. */
let sbMode = localStorage.getItem("dvb_sbmode") === "dim" ? "dim" : "on";
let sbIdle = Math.min(60, Math.max(1, parseInt(localStorage.getItem("dvb_sbidle"), 10) || 5));
let sbDim = Math.min(95, Math.max(0, parseInt(localStorage.getItem("dvb_sbdim"), 10) || 25));
let sbWidth = Math.min(24, Math.max(6, parseInt(localStorage.getItem("dvb_sbwidth"), 10) || 10));
let sbColor = localStorage.getItem("dvb_sbcolor") || "#a78bfa";
if (!/^#[0-9a-f]{6}$/i.test(sbColor)) sbColor = "#a78bfa";
let sbTimer = null, sbDimmed = false;
const SB_LIT = "1";   // full brightness while there's scroll activity

/* Rail width rides --sbw, thumb color rides --sb — both live-update so
   the change is visible even behind the sheet's translucent veil. The
   chart itself is shared with the Devin-activity sheet. */
const CC = window.DVBColorChart;
let sbPicker = null;
function applySbStyle() {
  const root = document.documentElement.style;
  root.setProperty("--sbw", sbWidth + "px");
  root.setProperty("--sb", sbColor);
  sbColorPrev.style.background = sbColor;
  sbColorHex.textContent = sbColor;
  if (sbPicker) sbPicker.paint();
}
sbPicker = CC.attach({
  sv: sbSV, svCursor: sbSVCur, hue: sbHue, hueCursor: sbHueCur,
  color: sbColor,
  onChange(hex) {
    sbColor = hex;
    localStorage.setItem("dvb_sbcolor", sbColor);
    applySbStyle();
  },
});

function sbApplyDim() {
  const o = (sbDim / 100).toFixed(2);
  chatThumb.style.opacity = o;
  chatThumbX.style.opacity = o;
}
function sbActivity() {
  if (sbMode !== "dim") return;
  sbDimmed = false;
  chatThumb.style.opacity = SB_LIT;
  chatThumbX.style.opacity = SB_LIT;
  clearTimeout(sbTimer);
  sbTimer = setTimeout(() => { sbDimmed = true; sbApplyDim(); }, sbIdle * 1000);
}
function applySbMode() {
  clearTimeout(sbTimer);
  if (sbMode === "dim") sbActivity();
  else {
    sbDimmed = false;
    chatThumb.style.opacity = SB_LIT;
    chatThumbX.style.opacity = SB_LIT;
  }
}
function paintSbSheet() {
  sbModeOn.classList.toggle("on", sbMode === "on");
  sbModeDim.classList.toggle("on", sbMode === "dim");
  sbIdleVal.textContent = sbIdle + "s";
  sbDimVal.textContent = sbDim + "%";
  sbWidthVal.textContent = sbWidth + "px";
  sbIdleRow.classList.toggle("sb-off", sbMode !== "dim");
  sbDimRow.classList.toggle("sb-off", sbMode !== "dim");
  applySbStyle();
}
function saveSb() {
  localStorage.setItem("dvb_sbmode", sbMode);
  localStorage.setItem("dvb_sbidle", String(sbIdle));
  localStorage.setItem("dvb_sbdim", String(sbDim));
  localStorage.setItem("dvb_sbwidth", String(sbWidth));
}
applySbMode();

/* Settings toggles are compact buttons — .set-on is the accent highlight
   (plain .on stays reserved for the composer's red mic state). */
function setToggleState(btn, on) {
  btn.classList.toggle("set-on", on);
  btn.setAttribute("aria-pressed", on ? "true" : "false");
  const s = btn.querySelector(".set-state");
  if (s) s.textContent = on ? "On" : "Off";
}
function paintRemic() { setToggleState(remicBtn, remic); }
remicBtn.onclick = () => {
  remic = !remic;
  localStorage.setItem("dvb_remic", remic ? "on" : "off");
  paintRemic();
};
paintRemic();

/* Done-chime toggle — highlighted = on. Test plays the sound even when
   the toggle is off (that's the point of a test). */
function paintChime() { setToggleState(chimeBtn, chimeOn); }
chimeBtn.onclick = () => {
  chimeOn = !chimeOn;
  localStorage.setItem("dvb_chime", chimeOn ? "on" : "off");
  paintChime();
};
chimeTest.onclick = playDoneChime;
paintChime();

/* Activity bubble settings — the Settings-grid button is a normal sheet
   opener, not an on/off toggle. Inside the sheet: visibility, rim color
   (same any-color chart as scrollbars), and border width. Everything is
   per-device localStorage and live-applies behind the translucent veil. */
let actBubbleOn = localStorage.getItem("dvb_actbubble") !== "off";
let actColor = localStorage.getItem("dvb_actcolor") || "#0ee05e";
if (!/^#[0-9a-f]{6}$/i.test(actColor)) actColor = "#0ee05e";
let actBorderWidth = parseInt(localStorage.getItem("dvb_actborderw"), 10);
if (!Number.isFinite(actBorderWidth)) actBorderWidth = 2;
actBorderWidth = Math.min(8, Math.max(0, actBorderWidth));
/* See-through percent: 0 = solid card, 90 = barely there (the rim,
   dashed ring, glow, and blur stay — only the fill fades). */
let actAlpha = parseInt(localStorage.getItem("dvb_actalpha"), 10);
if (!Number.isFinite(actAlpha)) actAlpha = 60;
actAlpha = Math.min(90, Math.max(0, actAlpha));
let actPicker = null;
function applyActStyle() {
  const root = document.documentElement.style;
  const rgb = CC.hexToRgb(actColor);
  root.setProperty("--act-color", actColor);
  /* Full rgba() strings in vars — some WebViews drop var()-inside-rgba(). */
  const c = rgb.r + ", " + rgb.g + ", " + rgb.b;
  /* Border family follows the Transparency stepper — a see-through card
     with a full-strength rim still reads as solid. fade() scales each
     chrome alpha by the same solidity factor as the fill. */
  const solid = (100 - actAlpha) / 100;
  const fade = (a) => (a * solid).toFixed(2);
  root.setProperty("--act-rim", "rgba(" + c + ", " + fade(0.85) + ")");
  root.setProperty("--act-ring", "rgba(" + c + ", " + fade(0.45) + ")");
  root.setProperty("--act-glow", "rgba(" + c + ", " + fade(0.3) + ")");
  root.setProperty("--act-grip", "rgba(" + c + ", " + fade(0.9) + ")");
  root.setProperty("--act-pill", "rgba(" + c + ", " + fade(0.15) + ")");
  root.setProperty("--act-borderw", actBorderWidth + "px");
  /* Whole rgba() in the var — var() *inside* rgba() is dropped as an
     invalid declaration on some WebViews, which silently killed the
     Transparency stepper while border width (plain var) still worked. */
  const actFill = "rgba(19, 26, 38, " + solid + ")";
  /* Frost scales with solidity — at high see-through the blur drops too,
     so 90% is real glass instead of a milky card. */
  const actBlur = (2 + 8 * solid).toFixed(1) + "px";
  root.setProperty("--act-fill", actFill);
  root.setProperty("--act-blur", actBlur);
  /* Inline too — some WebViews drop var()-fed backgrounds; a direct
     style can never miss. Covers the live card and the preview clone.
     The drop shadow fades with the card or it stays a floating dark
     rectangle around a clear pane. */
  const actFrost = "blur(" + actBlur + ") saturate(1.2)";
  const actShadow = "0 8px 24px rgba(0, 0, 0, " + fade(0.5) + "), 0 0 18px rgba(" + c + ", " + fade(0.3) + ")";
  const actRim = "rgba(" + c + ", " + fade(0.85) + ")";
  const actRing = "rgba(" + c + ", " + fade(0.45) + ")";
  actBubble.style.background = actFill;
  actBubble.style.backdropFilter = actFrost;
  actBubble.style.webkitBackdropFilter = actFrost;
  actBubble.style.boxShadow = actShadow;
  actBubble.style.borderColor = actRim;
  actBubble.style.outlineColor = actRing;
  if (actPreviewEl) {
    actPreviewEl.style.background = actFill;
    actPreviewEl.style.backdropFilter = actFrost;
    actPreviewEl.style.webkitBackdropFilter = actFrost;
    actPreviewEl.style.boxShadow = actShadow;
    actPreviewEl.style.borderColor = actRim;
    actPreviewEl.style.outlineColor = actRing;
  }
  actColorPrev.style.background = actColor;
  actColorHex.textContent = actColor;
  actBorderVal.textContent = actBorderWidth + "px";
  actAlphaVal.textContent = actAlpha + "%";
  if (actPicker) actPicker.paint();
  /* DIAG: report what the card actually computes to — settles whether the
     WebView applies the inline fill or drops it. */
  const diagEl = actPreviewEl || actBubble;
  xlog("act a=" + actAlpha + " fill=" + actFill + " rim=" + actRim +
       " el=" + (actPreviewEl ? "clone" : "live") +
       " inline=" + (diagEl.style.background || "none") +
       " computed=" + getComputedStyle(diagEl).backgroundColor);
}
function paintActBubble() {
  actVisibleBtn.textContent = actBubbleOn ? "On" : "Off";
  actVisibleBtn.setAttribute("aria-pressed", actBubbleOn ? "true" : "false");
  actBubble.classList.toggle("off", !actBubbleOn);
  applyActStyle();
}
function saveActLook() {
  localStorage.setItem("dvb_actcolor", actColor);
  localStorage.setItem("dvb_actborderw", String(actBorderWidth));
  localStorage.setItem("dvb_actalpha", String(actAlpha));
}
actVisibleBtn.onclick = () => {
  actBubbleOn = !actBubbleOn;
  localStorage.setItem("dvb_actbubble", actBubbleOn ? "on" : "off");
  paintActBubble();
};
actBorderDown.onclick = () => {
  actBorderWidth = Math.max(0, actBorderWidth - 1);
  saveActLook();
  applyActStyle();
};
actBorderUp.onclick = () => {
  actBorderWidth = Math.min(8, actBorderWidth + 1);
  saveActLook();
  applyActStyle();
};
actAlphaDown.onclick = () => {
  actAlpha = Math.max(0, actAlpha - 5);
  saveActLook();
  applyActStyle();
};
actAlphaUp.onclick = () => {
  actAlpha = Math.min(90, actAlpha + 5);
  saveActLook();
  applyActStyle();
};
/* Done timer — how long the ✓ Done receipt stays before fading, in
   half-second steps (0.5–30s). */
function paintActHold() {
  actHoldVal.textContent = (actHoldSec % 1 ? actHoldSec.toFixed(1) : actHoldSec) + "s";
}
function actSetHold(v) {
  actHoldSec = Math.min(30, Math.max(0.5, Math.round(v * 2) / 2));
  localStorage.setItem("dvb_acthold", String(actHoldSec));
  paintActHold();
}
actHoldDown.onclick = () => actSetHold(actHoldSec - 0.5);
actHoldUp.onclick = () => actSetHold(actHoldSec + 0.5);
paintActHold();
/* The color chart hides behind its row button — the open chart used to
   cover the Done button at the bottom of the sheet. Same pattern on the
   Scrollbars sheet. */
function colorRowToggle(btn, picker) {
  const open = picker.hidden;
  picker.hidden = !open;
  btn.setAttribute("aria-expanded", String(open));
  btn.classList.toggle("open", open);
}
actColorBtn.onclick = () => colorRowToggle(actColorBtn, actColorPicker);
actPicker = CC.attach({
  sv: actSV, svCursor: actSVCur, hue: actHue, hueCursor: actHueCur,
  color: actColor,
  onChange(hex) {
    actColor = hex;
    saveActLook();
    applyActStyle();
  },
});
/* Live preview: instead of fighting every hide path on the real bubble
   (idle poll, Done fade, chat-switch reset), the sheet shows a clone
   appended INSIDE the veil — nothing can hide it while the sheet is
   open, and it inherits the same --act-* vars so style steps preview
   live. The veil also lightens so the chat behind the card shows
   through — otherwise a transparent dark card over a 60%-black veil
   still reads as solid. */
let actPreviewEl = null;
let actPreviewBg = null;
function actPeekOn() {
  actSheet.classList.add("lite");
  if (actPreviewEl) return;
  /* Striped patch behind the preview clone — the card fill (#131a26)
     nearly matches the page bg (#0b0f17), so over empty chat even a
     fully transparent card looks unchanged. Stripes bleeding through
     make the Transparency stepper visibly alive. */
  actPreviewBg = document.createElement("div");
  actPreviewBg.className = "act-preview-underlay";
  actSheet.appendChild(actPreviewBg);
  actPreviewEl = actBubble.cloneNode(true);
  actPreviewEl.id = "actPreviewCard";
  actPreviewEl.className = "act-bubble act-preview-card";
  actPreviewEl.hidden = false;
  actPreviewEl.removeAttribute("style");
  const latest = actPreviewEl.querySelector(".act-bubble-latest");
  if (latest) latest.textContent = "⚙ Devin is working…";
  const count = actPreviewEl.querySelector(".act-bubble-count");
  if (count) count.hidden = true;
  const list = actPreviewEl.querySelector(".act-bubble-list");
  if (list) list.innerHTML = "";
  actSheet.appendChild(actPreviewEl);
  /* The clone opens with no inline style — repaint so its fill/blur
     are set directly, not just through the vars. */
  applyActStyle();
}
function actPeekOff() {
  actSheet.classList.remove("lite");
  if (actPreviewEl) { actPreviewEl.remove(); actPreviewEl = null; }
  if (actPreviewBg) { actPreviewBg.remove(); actPreviewBg = null; }
}
function actCloseSheet() { actSheet.hidden = true; actPeekOff(); }
actBtn.onclick = () => { menuSheet.hidden = true; paintActBubble(); actSheet.hidden = false; actPeekOn(); };
actDone.onclick = actCloseSheet;
actSheet.onclick = (e) => { if (e.target === actSheet) actCloseSheet(); };
paintActBubble();

/* Chime sound picker — tap a row to preview it (plays instantly), the
   row highlights, and the small Save button keeps the pick. Closing via
   ✕ / backdrop / Esc discards it. */
let chimePick = chimeSound;
function chimeSoundName(key) {
  const s = CHIME_SOUNDS.find((x) => x.key === key);
  return s ? s.name : key;
}
function paintChimeSound() {
  const v = chimeSoundBtn.querySelector(".set-state");
  if (v) v.textContent = chimeSoundName(chimeSound);
}
function paintChimePick() {
  [...chimeList.children].forEach((row, i) => {
    row.classList.toggle("sel", CHIME_SOUNDS[i] && CHIME_SOUNDS[i].key === chimePick);
  });
}
function openChimeSheet() {
  chimePick = chimeSound;
  chimeList.innerHTML = "";
  CHIME_SOUNDS.forEach((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pick-row";
    b.innerHTML =
      `<span class="pick-name">${esc(s.name)}</span>` +
      `<span class="pick-desc">${esc(s.hint)}</span>`;
    b.onclick = () => {
      chimePick = s.key;
      paintChimePick();
      playChimeNotes(s.notes);
    };
    chimeList.appendChild(b);
  });
  paintChimePick();
  chimeSheet.hidden = false;
}
chimeSoundBtn.onclick = () => { menuSheet.hidden = true; openChimeSheet(); };
chimeSave.onclick = () => {
  chimeSound = chimePick;
  localStorage.setItem("dvb_chime_sound", chimeSound);
  paintChimeSound();
  chimeSheet.hidden = true;
};
chimeSheet.onclick = (e) => { if (e.target === chimeSheet) chimeSheet.hidden = true; };
paintChimeSound();

/* Two chats can be open in separate windows — only the one in front may
   use the mic or make sound. Going hidden: drop any session (wantListening
   stays armed). Coming back: resume the mic like a reply just ended,
   and refresh state so a throttled background doesn't leave stale
   errors or unheard replies behind. */
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    stashDraft();
    stopSpeech();
    clearTimeout(startTimer);
    restartPending = false;
    listening = false;
    if (rec) { try { rec.abort(); } catch (_) {} }
    paintMicUI();
  } else {
    onAppResume();
    if (wantListening && !listening && !restartPending && !micHold && !speechActive) {
      startMic();
    }
  }
});
/* Other ways the app comes back to the front — bfcache restore, network
   return, window focus (browser tab / desktop PWA). Debounced inside. */
addEventListener("pageshow", (e) => { if (e.persisted) onAppResume(); });
addEventListener("online", onAppResume);
addEventListener("focus", onAppResume);

/* ---------- picker sheet (shared by mode / model / workspace) ---------- */
const PICK_CAP = 300; // long catalogs render capped — the filter narrows the rest

function openSheet(title, items, currentKey, render, onPick) {
  pickTitle.textContent = title;
  items.forEach((it) => { it._hay = Object.values(it).join(" ").toLowerCase(); });
  pickFilter.hidden = items.length <= 15;
  pickFilter.value = "";
  pickFilter.oninput = () => draw(pickFilter.value);
  function draw(q) {
    pickList.innerHTML = "";
    const ql = (q || "").trim().toLowerCase();
    const shown = items.filter((it) => !ql || it._hay.includes(ql));
    shown.slice(0, PICK_CAP).forEach((it) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pick-row" + (it.key === currentKey ? " sel" : "");
      b.innerHTML = render(it);
      b.onclick = (e) => {
        /* In-row ✎/✕ controls handle their own taps — don't select the
           row / close the sheet out from under them. */
        if (e.target.closest(".chat-del, .chat-edit")) return;
        pickSheet.hidden = true; onPick(it);
      };
      pickList.appendChild(b);
    });
    if (shown.length > PICK_CAP) {
      const more = document.createElement("div");
      more.className = "pick-more";
      more.textContent = `…and ${shown.length - PICK_CAP} more — filter to narrow`;
      pickList.appendChild(more);
    }
  }
  draw("");
  pickSheet.hidden = false;
}
pickSheet.onclick = (e) => { if (e.target === pickSheet) pickSheet.hidden = true; };
/* Delegated ✕/✎ handlers — survive picker re-draws from the filter box.
   stopPropagation keeps the tap from also selecting the row. */
pickList.addEventListener("click", (e) => {
  const x = e.target.closest(".chat-del");
  if (x) { e.stopPropagation(); deleteChat(x.dataset.id); return; }
  const ed = e.target.closest(".chat-edit");
  if (ed) { e.stopPropagation(); editChatTitle(ed); }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    pickSheet.hidden = true; menuSheet.hidden = true;
    sizeSheet.hidden = true; widthSheet.hidden = true;
    probSheet.hidden = true; probAutoOpened = false;
    sbSheet.hidden = true; usageSheet.hidden = true;
    chimeSheet.hidden = true; actCloseSheet();
    fbSheet.hidden = true;
    closeComposer();
  }
});

/* ---------- "What's happening" sheet — tap the status bar anytime it
   shows, or open it from Settings. Re-check re-polls; Stop reuses the
   same panic path as the dock ■ button. */
statusBar.onclick = () => { probAutoOpened = false; openProblemSheet(); };
probBtn.onclick = () => { probAutoOpened = false; menuSheet.hidden = true; openProblemSheet(); };
probRecheck.onclick = () => { probAutoOpened = false; pollState(); openProblemSheet(); };
/* Reload is the fix for the sign-in wall (lands on the Access login,
   which bounces back to the app after login) and a safe retry otherwise.
   softReload lets a pending SW update take over so the navigation can't
   be swallowed by the old worker's cache fallback. */
probLogin.onclick = () => softReload();
probStop.onclick = async () => {
  probAutoOpened = false;
  await stopSpeakBtn.onclick();
  setTimeout(openProblemSheet, 1200);
};
probDone.onclick = () => { probSheet.hidden = true; probAutoOpened = false; };
probSheet.onclick = (e) => {
  if (e.target === probSheet) { probSheet.hidden = true; probAutoOpened = false; }
};

/* ---------- settings tray (⋮) — text size + chat width steppers,
   persisted via CSS vars; chat + composer follow the font size.
   Width % widens the chat column itself — past 100% it overflows the
   right edge and the page scrolls horizontally. */
let chatFs = Math.min(2, Math.max(0.5, parseFloat(localStorage.getItem("dvb_fontfs")) || 1));
let chatW = Math.min(160, Math.max(30, parseFloat(localStorage.getItem("dvb_chatw")) || 100));
function applyFont() {
  document.documentElement.style.setProperty("--chatfs", chatFs.toFixed(2));
  fontVal.textContent = Math.round(chatFs * 100) + "%";
  localStorage.setItem("dvb_fontfs", chatFs.toFixed(2));
  updateChatRail();
  updateRailX();
}
function applyWidth() {
  document.documentElement.style.setProperty("--chatw", chatW + "%");
  wVal.textContent = chatW + "%";
  localStorage.setItem("dvb_chatw", chatW);
  updateChatRail();
  updateRailX();
}
menuBtn.onclick = () => { menuSheet.hidden = false; };
/* Circled-i next to the Settings title — opens the what-each-button-does
   sheet so users have a reminder without leaving the app. */
const setHelpSheet = $("setHelpSheet");
$("setHelpBtn").onclick = (e) => { e.stopPropagation(); setHelpSheet.hidden = false; };
setHelpSheet.onclick = (e) => { if (e.target === setHelpSheet) setHelpSheet.hidden = true; };
fontDown.onclick = () => { chatFs = Math.max(0.5, chatFs - 0.05); applyFont(); };
fontUp.onclick = () => { chatFs = Math.min(2, chatFs + 0.05); applyFont(); };
wDown.onclick = () => { chatW = Math.max(30, chatW - 1); applyWidth(); };
wUp.onclick = () => { chatW = Math.min(160, chatW + 1); applyWidth(); };
menuSheet.onclick = (e) => { if (e.target === menuSheet) menuSheet.hidden = true; };
fontBtn.onclick = () => { sizeSheet.hidden = false; };
widthBtn.onclick = () => { widthSheet.hidden = false; };
sizeSheet.onclick = (e) => { if (e.target === sizeSheet) sizeSheet.hidden = true; };
widthSheet.onclick = (e) => { if (e.target === widthSheet) widthSheet.hidden = true; };
sbColorBtn.onclick = () => colorRowToggle(sbColorBtn, sbColorPicker);
sbBtn.onclick = () => { menuSheet.hidden = true; paintSbSheet(); sbSheet.hidden = false; };
sbDone.onclick = () => { sbSheet.hidden = true; };
sbSheet.onclick = (e) => { if (e.target === sbSheet) sbSheet.hidden = true; };
/* ✕ on every sheet title — same close affordance as the composer. One
   delegated handler covers all .sheet-veil dialogs (settings, problem,
   scrollbars, pickers) including any added later. */
document.addEventListener("click", (e) => {
  const x = e.target.closest(".sheet-x");
  if (x) { const v = x.closest(".sheet-veil"); if (v) { v.hidden = true; if (v === actSheet) actPeekOff(); } }
});
sbModeOn.onclick = () => { sbMode = "on"; saveSb(); applySbMode(); paintSbSheet(); };
sbModeDim.onclick = () => { sbMode = "dim"; saveSb(); applySbMode(); paintSbSheet(); };
sbIdleDown.onclick = () => { sbIdle = Math.max(1, sbIdle - 1); saveSb(); paintSbSheet(); };
sbIdleUp.onclick = () => { sbIdle = Math.min(60, sbIdle + 1); saveSb(); paintSbSheet(); };
sbDimDown.onclick = () => { sbDim = Math.max(0, sbDim - 5); saveSb(); paintSbSheet(); if (sbDimmed) sbApplyDim(); };
sbDimUp.onclick = () => { sbDim = Math.min(95, sbDim + 5); saveSb(); paintSbSheet(); if (sbDimmed) sbApplyDim(); };
sbWidthDown.onclick = () => { sbWidth = Math.max(6, sbWidth - 1); saveSb(); applySbStyle(); paintSbSheet(); };
sbWidthUp.onclick = () => { sbWidth = Math.min(24, sbWidth + 1); saveSb(); applySbStyle(); paintSbSheet(); };
applyFont();
applyWidth();
applySbStyle();

function pickRow(nameHtml, descText, chipHtml) {
  return (
    `<span class="pick-name">${nameHtml}${chipHtml ? " " + chipHtml : ""}</span>` +
    (descText ? `<span class="pick-desc">${esc(descText)}</span>` : "")
  );
}

const tierClass = (t) =>
  /free/i.test(t || "") ? "free" : /cost|standard|premium|high/i.test(t || "") ? "cost" : "mid";
const tierChip = (t) => (t ? `<span class="chip ${tierClass(t)}">${esc(t)}</span>` : "");

/* ---------- mode ---------- */
let modeCatalog = [];

async function loadModes() {
  try {
    const r = await (await fetch("api/modes")).json();
    modeCatalog = r.modes || [];
    if (r.current && r.current !== modeBtn.dataset.mode) setModeBtn(r.current);
  } catch (_) { /* offline blip */ }
}

function setModeBtn(m) {
  modeBtn.dataset.mode = m;
  const item = modeCatalog.find((x) => x.key === m);
  modeBtn.textContent = (item ? item.label : m).toUpperCase();
  modeBtn.className = "mode-btn " + m;
}

modeBtn.onclick = () =>
  openSheet(
    "Devin mode",
    modeCatalog,
    modeBtn.dataset.mode,
    (m) => pickRow(esc(m.label), m.desc),
    async (m) => {
      setModeBtn(m.key);
      await fetch("api/mode", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: m.key }),
      });
    }
  );

/* ---------- model ---------- */
let modelCatalog = [], currentModelUid = "";

async function loadModels() {
  try {
    const r = await (await fetch("api/models")).json();
    modelCatalog = r.models || [];
    if (r.current) { currentModelUid = r.current; setBadge(); }
  } catch (_) { /* offline blip */ }
}

function clipHtml(m) {
  if (!m || m.img === undefined) return "";
  if (m.img === null)
    return ' <span class="clip unk" title="image support unknown">📎</span>';
  const cls = m.img ? "clip ok" : "clip no";
  const tip = m.img ? "can view images" : "no image support";
  return ` <span class="${cls}" title="${tip}">📎</span>`;
}

function setBadge() {
  const m = modelCatalog.find((x) => x.uid === currentModelUid);
  modelBadge.innerHTML =
    (m
      ? esc(m.label) + (m.tier ? " · " + esc(m.tier) : "")
      : esc(currentModelUid || "Model…")) + clipHtml(m);
  modelBadge.className =
    "model-badge" + (m && m.tier ? " tier-" + tierClass(m.tier) : "");
  const noAttach = !!m && m.img === false;
  attachBlocked = noAttach;
  attachBtn.classList.toggle("clip-off", noAttach);
  composerAttach.classList.toggle("clip-off", noAttach);
  attachBtn.title = noAttach
    ? "This model can't attach images"
    : "Attach image";
}

modelBadge.onclick = () =>
  openSheet(
    "Model",
    modelCatalog.map((m) => ({ ...m, key: m.uid })),
    currentModelUid,
    (m) =>
      pickRow(
        esc(m.label) + clipHtml(m) +
          (m.new ? ' <span class="chip new">NEW</span>' : "") +
          (m.beta ? ' <span class="chip mid">BETA</span>' : ""),
        m.desc || m.family,
        tierChip(m.tier)
      ),
    async (m) => {
      currentModelUid = m.uid;
      setBadge();
      await fetch("api/model", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: m.uid }),
      });
    }
  );

/* ---------- workspace picker ---------- */
wsBtn.onclick = () =>
  openSheet(
    "Workspace",
    wsCatalog.map((p) => ({ key: p, path: p })),
    currentWs,
    (w) => pickRow(esc(shortWs(w.path) || w.path), w.path),
    (w) => selectWorkspace(w.path)
  );

/* ---------- chats ---------- */
/* Two-line tab like Devin Desktop's session titles but tighter: 💬N on
   top, a condensed first-question snippet under it. */
function setChatBtn() {
  const n = (chatTitle || "").replace(/^chat\s*/i, "") || "?";
  chatBtn.innerHTML =
    `<span class="chat-btn-num">💬${n}</span>` +
    (chatDesc ? `<span class="chat-btn-desc">${esc(chatDesc)}</span>` : "");
  chatBtn.title = "Switch chat — " + (chatTitle || "…") + (chatDesc ? ": " + chatDesc : "");
}

/* Interstitial while a chat switch loads — replaces the old blank flash
   that made taps look ignored. Cleared by the first non-stale pollState,
   or by a safety timeout so a dead bridge can't trap the view. */
const switchVeil = $("switchVeil"), switchLabel = $("switchLabel"), switchSpin = $("switchSpin");
const switchErr = $("switchErr"), switchErrMsg = $("switchErrMsg");
const switchErrDetail = $("switchErrDetail"), switchRetry = $("switchRetry"), switchCancel = $("switchCancel");
let switchTimer = null;

function showSwitching(label) {
  switchLabel.textContent = "Switching to " + label + "…";
  switchErr.hidden = true;
  switchSpin.hidden = false;
  switchVeil.hidden = false;
  clearTimeout(switchTimer);
  switchTimer = setTimeout(hideSwitching, 8000);
}

function hideSwitching() {
  clearTimeout(switchTimer);
  switchTimer = null;
  switchVeil.hidden = true;
  switchErr.hidden = true;
  switchSpin.hidden = false;
}

/* Failure inside the veil: friendly line + copyable technical detail +
   Retry (re-runs the same switch) / Cancel. No safety timeout while the
   user is reading — it stays until dismissed. */
function switchFail(msg, detail, retry) {
  clearTimeout(switchTimer);
  switchLabel.textContent = "Hmm, that didn't go through.";
  switchSpin.hidden = true;
  switchErrMsg.textContent = msg;
  switchErrDetail.value = detail || "";
  switchErr.hidden = false;
  switchVeil.hidden = false;
  switchRetry.onclick = retry;
  switchCancel.onclick = hideSwitching;
  switchErrDetail.onclick = () => switchErrDetail.select();
  xlog("switch fail: " + msg + " | " + (detail || ""));
}

async function deleteChat(id) {
  xlog("chat delete: " + id);
  await fetch("api/chat/delete", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  const r = await (await fetch("api/chats")).json();
  chatCatalog = r.chats || [];
  if (id === chatId) {
    /* Deleted the chat we're viewing — adopt whatever the server made
       active and repaint. */
    chatId = r.active;
    chatTitle = "";
    chatDesc = "";
    resetChatView();
    pollState();
  }
  chatBtn.onclick(); // re-render the sheet so numbering shifts immediately
}

async function switchChat(c) {
  xlog("chat pick: " + c.key);
  /* Anything still talking belongs to the chat we're leaving. */
  stopSpeech();
  /* Veil from the tap — it doesn't lift until THIS chat's state lands
     (a fresh empty chat paints instantly and the veil drops on it). */
  showSwitching(c.key === "__new" ? "a new chat" : (c.title || c.key));
  if (c.key === "__new") {
    let r, txt = "";
    try {
      r = await fetch("api/chats/new", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      txt = await r.text();
    } catch (e) {
      return switchFail(
        "Couldn't reach the bridge to make a new chat.",
        "fetch api/chats/new: " + e,
        () => switchChat({ key: "__new", title: "＋ New chat" }));
    }
    let cj = null;
    try { cj = JSON.parse(txt); } catch (_) {}
    if (!r.ok || !cj || !cj.id)
      return switchFail(
        "The bridge didn't make the chat.",
        `api/chats/new -> ${r.status} ${txt.slice(0, 160)}`,
        () => switchChat({ key: "__new", title: "＋ New chat" }));
    c = { key: cj.id, id: cj.id, title: cj.title, desc: cj.desc || "" };
    xlog("chats/new -> " + JSON.stringify(cj).slice(0, 120));
  }
  /* Remember where we were — if the server won't confirm the switch we
     roll back so the view and chatId stay honest. */
  const prev = { id: chatId, title: chatTitle, desc: chatDesc };
  chatId = c.id || c.key;
  chatTitle = c.title || chatTitle;
  chatDesc = c.desc || "";
  if (PINNED_CHAT) {
    history.replaceState(null, "", "?chat=" + encodeURIComponent(chatId));
  } else {
    /* Checks & balances: ask the server to switch, then verify — api/chat
       echoes the bridge's real active id, so we confirm it landed.
       One retry built in; a real failure gets the friendly card. */
    let ok = false;
    for (let i = 0; i < 2 && !ok; i++) {
      try {
        const r = await fetch("api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: chatId }),
        });
        const j = r.ok ? await r.json().catch(() => null) : null;
        ok = !!(j && j.active === chatId);
        if (!ok) xlog("api/chat confirm " + i + " -> " + r.status);
      } catch (e) { xlog("api/chat threw: " + e); }
    }
    if (!ok) {
      chatId = prev.id; chatTitle = prev.title; chatDesc = prev.desc;
      return switchFail(
        "The bridge didn't confirm the switch to " + (c.title || c.key) + ".",
        "api/chat set_active — check bridge.log for details",
        () => switchChat({ key: c.id || c.key, id: c.id || c.key, title: c.title, desc: c.desc }));
    }
  }
  resetChatView();
  setChatBtn();
  setStatusText("On " + (chatTitle || chatId) + ".", 5);
  pollState();
}

function editChatTitle(ed) {
  const row = ed.closest(".pick-row");
  if (!row) return;
  const { id, label, desc, custom } = ed.dataset;
  const d = document.createElement("div");
  d.className = "pick-row chat-edit-row";
  d.innerHTML =
    `<div class="chat-two-line"><b>${esc(label)}</b> — ` +
    `<input class="chat-title-in" type="text" maxlength="60" ` +
    `value="${escAttr(custom || desc || "")}" placeholder="Name this chat">` +
    `</div><span class="chat-edit chat-save" title="Save name">✓</span>`;
  row.replaceWith(d);
  const inp = d.querySelector(".chat-title-in");
  let done = false;
  const commit = async (save) => {
    if (done) return;
    done = true;
    const v = inp.value.trim();
    if (save && v !== (custom || "").trim()) {
      await fetch("api/chat/rename", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, title: v }),
      });
      const r = await (await fetch("api/chats")).json();
      chatCatalog = r.chats || [];
      if (id === chatId) pollState(); // topbar desc may change
    }
    if (!pickSheet.hidden) chatBtn.onclick(); // redraw rows in place
  };
  inp.addEventListener("keydown", (e) => {
    e.stopPropagation(); // keep Esc from closing the whole sheet
    if (e.key === "Enter") commit(true);
    else if (e.key === "Escape") commit(false);
  });
  inp.addEventListener("blur", () => commit(true));
  inp.addEventListener("click", (e) => e.stopPropagation());
  d.querySelector(".chat-save").addEventListener("click", (e) => {
    e.stopPropagation();
    commit(true);
  });
  inp.focus();
  inp.select();
}

chatBtn.onclick = () => {
  xlog("chat tap — " + chatCatalog.length + " chats");
  openSheet(
    "Chats",
    chatCatalog
      .map((c) => ({ key: c.id, title: c.title, desc: c.desc, custom: c.custom || "" }))
      .concat([{ key: "__new", title: "＋ New chat" }]),
    chatId,
    /* Row = bold "Chat N" flowing straight into the subject on the same
       line, bleeding onto line 2 — both lines carry the description.
       ✎ opens an inline rename field; ✕ closes that chat. */
    (c) =>
      `<div class="chat-row-wrap">` +
      `<div class="chat-two-line"><b>${esc(c.title)}</b> — <span class="chat-two-desc">${esc(
        c.desc || (c.key === "__new" ? "Start a fresh conversation" : "Empty chat")
      )}</span></div>` +
      (c.key !== "__new"
        ? `<span class="chat-edit" data-id="${escAttr(c.key)}" data-label="${escAttr(c.title)}" ` +
          `data-desc="${escAttr(c.desc || "")}" data-custom="${escAttr(c.custom || "")}" ` +
          `title="Rename chat">✎</span>` +
          `<span class="chat-del" data-id="${escAttr(c.key)}" title="Close chat">✕</span>`
        : "") +
      `</div>`,
    switchChat
  );
};

/* ---------- usage info — account quota from /api/usage (same
   GetUserStatus call the CLI's /usage panel makes). The corner pill
   shows whatever the user picked in the Usage info sheet; the sheet
   shows the full breakdown plus the "Show in corner" picker. */
const USAGE_METRICS = [
  { key: "day",       label: "Day quota left",    hint: "Percent of today's Devin quota remaining" },
  { key: "week",      label: "Week quota left",   hint: "Percent of this week's Devin quota remaining" },
  { key: "dayreset",  label: "Day reset in",      hint: "Countdown to the daily quota reset" },
  { key: "weekreset", label: "Week reset in",     hint: "Countdown to the weekly quota reset" },
  { key: "plan",      label: "Plan",              hint: "Your Devin plan name" },
  { key: "renew",     label: "Renews",            hint: "Billing cycle renewal date" },
  { key: "overage",   label: "On-demand balance", hint: "Prepaid on-demand credit balance" },
];
let usageShow = (() => {
  try {
    const v = JSON.parse(localStorage.getItem("dvb_usageshow"));
    return Array.isArray(v) ? v.filter((k) => USAGE_METRICS.some((m) => m.key === k)) : ["day", "week"];
  } catch (_) { return ["day", "week"]; }
})();
let usageData = null, usageErr = "";

function saveUsageShow() {
  localStorage.setItem("dvb_usageshow", JSON.stringify(usageShow));
}

/* unix seconds → "45m" / "4h 12m" / "2d 3h" / "now" */
function fmtReset(ts) {
  if (!ts) return "—";
  const s = Math.max(0, Math.round(ts - Date.now() / 1000));
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h + "h" + (m ? " " + m + "m" : "");
  }
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
  return d + "d" + (h ? " " + h + "h" : "");
}

function fmtDay(ts) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleDateString(undefined,
    { month: "short", day: "numeric", year: "numeric" });
}

function fmtMoney(usd) {
  if (usd == null) return "—";
  const v = Math.abs(usd) < 0.005 ? 0 : usd;
  return (v < 0 ? "-$" : "$") + Math.abs(v).toFixed(2);
}

function usageChipText(key) {
  const u = usageData || {};
  switch (key) {
    case "day":       return u.day_pct == null ? "D —" : "D " + u.day_pct + "%";
    case "week":      return u.week_pct == null ? "W —" : "W " + u.week_pct + "%";
    case "dayreset":  return "↻ " + fmtReset(u.day_reset);
    case "weekreset": return "↻ " + fmtReset(u.week_reset);
    case "plan":      return u.plan || "Plan";
    case "renew":     return u.plan_end ? fmtDay(u.plan_end) : "Renews —";
    case "overage":   return fmtMoney(u.overage_usd);
    default:          return "";
  }
}

function paintUsagePill() {
  if (!usageShow.length) {
    usagePill.hidden = true;
    usagePill.textContent = "";
    return;
  }
  usagePill.hidden = false;
  usagePill.textContent = usageShow.map(usageChipText).join(" · ");
  /* Quota pills go amber under 20% left, red under 5%. */
  const vals = [];
  if (usageData) {
    if (usageShow.includes("day") && usageData.day_pct != null) vals.push(usageData.day_pct);
    if (usageShow.includes("week") && usageData.week_pct != null) vals.push(usageData.week_pct);
  }
  const min = vals.length ? Math.min.apply(null, vals) : 100;
  usagePill.classList.toggle("low", min <= 20 && min > 5);
  usagePill.classList.toggle("crit", min <= 5);
}

function usageBar(pct) {
  if (pct == null) return "";
  const cls = pct <= 5 ? "crit" : pct <= 20 ? "low" : "";
  return `<div class="usage-bar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
}

function paintUsageLive() {
  if (usageErr) {
    usageLive.innerHTML = `<div class="usage-err">Couldn't load usage — ${esc(usageErr)}</div>`;
    return;
  }
  const u = usageData;
  if (!u) { usageLive.innerHTML = `<div class="usage-err">Loading…</div>`; return; }
  const quotaRow = (label, pct, reset) =>
    `<div class="usage-line">` +
    `<div class="usage-line-top"><b>${label}</b>` +
    `<span class="u-val">${pct == null ? "—" : pct + "% left"}</span></div>` +
    usageBar(pct) +
    `<div class="usage-sub">resets in ${fmtReset(reset)}</div></div>`;
  const planSub =
    (u.plan_start && u.plan_end
      ? "cycle " + fmtDay(u.plan_start) + " → " + fmtDay(u.plan_end)
      : (u.plan_end ? "renews " + fmtDay(u.plan_end) : "")) +
    (u.org ? (u.plan_end || u.plan_start ? " · " : "") + esc(u.org) : "");
  usageLive.innerHTML =
    quotaRow("Day quota", u.day_pct, u.day_reset) +
    quotaRow("Week quota", u.week_pct, u.week_reset) +
    `<div class="usage-line"><div class="usage-line-top"><b>Plan</b>` +
    `<span class="u-val">${esc(u.plan || "—")}</span></div>` +
    `<div class="usage-sub">${planSub}</div></div>` +
    `<div class="usage-line"><div class="usage-line-top"><b>On-demand balance</b>` +
    `<span class="u-val">${fmtMoney(u.overage_usd)}</span></div></div>` +
    `<a class="usage-manage" href="${escAttr(u.manage_url || "https://app.devin.ai/settings/usage")}" ` +
    `target="_blank" rel="noopener">Manage usage on app.devin.ai ↗</a>`;
}

function paintUsagePick() {
  usagePick.innerHTML = "";
  USAGE_METRICS.forEach((m) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mini-btn sb-mode" + (usageShow.includes(m.key) ? " on" : "");
    b.textContent = m.label;
    b.title = m.hint;
    b.onclick = () => {
      usageShow = usageShow.includes(m.key)
        ? usageShow.filter((k) => k !== m.key)
        : usageShow.concat(m.key);
      saveUsageShow();
      paintUsagePick();
      paintUsagePill();
    };
    usagePick.appendChild(b);
  });
}

async function loadUsage(fresh) {
  try {
    const r = await fetch("api/usage" + (fresh ? "?fresh=1" : ""));
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (j && j.ok) { usageData = j; usageErr = ""; }
    else usageErr = (j && j.error) || "no data";
  } catch (e) {
    usageErr = String((e && e.message) || e);
  }
  paintUsagePill();
  paintUsageLive();
}

function openUsageSheet() {
  paintUsagePick();
  paintUsageLive();
  usageSheet.hidden = false;
  loadUsage(true);
}
usageBtn.onclick = () => { menuSheet.hidden = true; openUsageSheet(); };
usageDone.onclick = () => { usageSheet.hidden = true; };
usageSheet.onclick = (e) => { if (e.target === usageSheet) usageSheet.hidden = true; };
usagePill.onclick = openUsageSheet;
/* Refresh the pill + an open sheet once a minute — the bridge caches
   upstream for 60s anyway, so this is one account call per minute. */
setInterval(() => {
  if (!usageSheet.hidden || !usagePill.hidden) loadUsage();
}, 60000);
loadUsage();
paintUsagePick();

/* ---------- feedback → DevPortal ---------- */
/* The bar only exists when the bridge has an app secret; meta also
   carries the saved sender name (prefill) and the unread-reply count
   that dots the bar. */
let fbMeta = null;

/* Device the person is actually holding — the bridge only reports its own
   PC otherwise. userAgentData high-entropy values give the real Android
   model on Chrome; iOS model stays "iPhone" (UA carries the OS version). */
async function fbDevice() {
  const d = {
    ua: navigator.userAgent || "",
    platform: navigator.platform || "",
    lang: navigator.language || "",
    screen: screen.width + "x" + screen.height + "@" + (window.devicePixelRatio || 1),
    touch: navigator.maxTouchPoints > 0,
  };
  try {
    if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      const h = await navigator.userAgentData.getHighEntropyValues(
        ["model", "platform", "platformVersion", "mobile"]);
      d.model = h.model || "";
      d.osName = h.platform || "";
      d.osVersion = h.platformVersion || "";
      d.mobile = !!h.mobile;
    }
  } catch (_) { /* older browsers — UA string above still helps */ }
  return d;
}

async function loadFeedbackMeta() {
  try {
    fbMeta = await (await fetch("api/feedback/meta")).json();
  } catch (_) {
    fbMeta = null;
  }
  const on = !!(fbMeta && fbMeta.configured);
  fbBar.hidden = !on;
  fbApplyUnread(on ? (fbMeta.unread || 0) : 0, { toast: false });
}

/* TrayOps-style awareness: the unread count rides the regular state poll,
   the bar label goes amber with "(N)", and a toast pops when a NEW reply
   lands so you find out without opening the menu. */
let fbLastUnread = 0;
let fbToastTimer = null;
function fbApplyUnread(n, { toast = true } = {}) {
  n = Math.max(0, n | 0);
  fbLab.textContent = n > 0 ? "Feedback (" + n + ")" : "Send feedback";
  fbLab.classList.toggle("unread", n > 0);
  fbDot.hidden = !(n > 0);
  /* Amber count pinned on the ⋮ button — the always-visible signal that a
     reply is waiting, same spot TrayOps badges its Help menu. */
  const mb = $("menuFbBadge");
  mb.hidden = !(n > 0);
  mb.textContent = n > 9 ? "9+" : String(n);
  if (toast && n > fbLastUnread) {
    const added = n - fbLastUnread;
    fbToast.textContent = added === 1
      ? "New reply waiting — tap Feedback"
      : added + " new replies — tap Feedback";
    fbToast.hidden = false;
    clearTimeout(fbToastTimer);
    fbToastTimer = setTimeout(() => { fbToast.hidden = true; }, 4000);
  }
  fbLastUnread = n;
}
function fbNote(text, cls) {
  fbStatus.textContent = text;
  fbStatus.className = "fb-status" + (cls ? " " + cls : "");
  fbStatus.hidden = !text;
}
fbBar.onclick = async () => {
  menuSheet.hidden = true;
  fbNote("");
  /* Hosted bundle wins when the bridge can serve it (it version-checks the
     portal itself); the native form below is the offline/legacy fallback. */
  let hosted = false;
  try { hosted = (await fetch("api/feedback/ui")).ok; } catch (_) {}
  if (hosted) {
    fbListView.hidden = true;
    fbFrame.hidden = false;
    fbFrame.src = "api/feedback/ui?t=" + Date.now();
    fbSheet.hidden = false;
    loadFeedbackMeta();
    return;
  }
  fbFrame.hidden = true;
  fbListView.hidden = false;
  await loadFeedbackMeta();
  // Replies waiting → open straight to the ticket list, like TrayOps.
  if (fbLastUnread > 0) fbHistory.checked = true;
  fbSheet.hidden = false;
  loadFeedbackThreads();
};

fbHistory.onchange = () => {
  fbTicketWrap.hidden = !fbHistory.checked;
  if (fbHistory.checked) loadFeedbackThreads();
};

/* Ticket list + chat-style thread view — same flow as TrayOps: the list
   sits under the compose form, tapping a ticket swaps to a bubble view
   with reply box and close/reopen actions. */
let fbThreadsCache = [];
let fbActiveThreadId = null;

function fbStatusLabel(status) { return (status || "open") === "closed" ? "Closed" : "Open"; }

async function fetchFeedbackThreads() {
  try {
    const data = await (await fetch("api/feedback/threads")).json();
    fbThreadsCache = (data && data.threads) || [];
  } catch (_) {
    fbThreadsCache = []; // portal unreachable — compose still works
  }
}

function renderFeedbackTicketList() {
  fbTicketList.innerHTML = "";
  fbTicketWrap.hidden = !(fbHistory.checked && fbThreadsCache.length);
  for (const t of fbThreadsCache) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fb-ticket";
    const sub = document.createElement("div");
    sub.className = "fb-ticket-sub";
    sub.textContent = (t.subject || "").trim() || t.id;
    const unread = t.unreadAdminReplies || 0;
    if (unread > 0) {
      const tag = document.createElement("span");
      tag.className = "fb-unread-tag";
      tag.textContent = "(" + unread + ")";
      sub.appendChild(tag);
    }
    const meta = document.createElement("div");
    meta.className = "fb-ticket-meta";
    meta.textContent = "Ticket " + t.id + " · " + fbStatusLabel(t.status);
    btn.appendChild(sub);
    btn.appendChild(meta);
    btn.onclick = () => openFeedbackThread(t.id);
    fbTicketList.appendChild(btn);
  }
}

async function loadFeedbackThreads() {
  await fetchFeedbackThreads();
  renderFeedbackTicketList();
}

function fbFindThread(id) {
  return fbThreadsCache.find((t) => t.id === id) || null;
}

function openFeedbackThread(id) {
  const t = fbFindThread(id);
  if (!t) return;
  fbActiveThreadId = id;
  // TrayOps layout: the thread is a SECOND window — the feedback sheet
  // with its ticket list stays open underneath.
  fbThreadSheet.hidden = false;
  renderFeedbackThread();
  /* No .focus() here — focusing on open pops the keyboard over the thread.
     The field focuses itself when the user actually taps it. */
  if (t.unreadAdminReplies > 0) {
    t.unreadAdminReplies = 0;
    fetch("api/feedback/read", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: id }),
    }).then(loadFeedbackMeta).catch(() => {});
  }
}

function renderFeedbackThread() {
  const t = fbFindThread(fbActiveThreadId);
  if (!t) { closeFeedbackThread(); return; }
  const closed = (t.status || "open") === "closed";
  fbThreadTitle.textContent = (t.subject || "").trim() || t.id;
  fbThreadMeta.innerHTML = 'Ticket ' + esc(t.id) + ' · <span class="' + (closed ? "closed" : "open") + '">' +
    fbStatusLabel(t.status) + "</span>";

  fbThreadMsgs.innerHTML = "";
  for (const m of t.messages || []) {
    const mine = m.role === "user";
    const bub = document.createElement("div");
    bub.className = "fb-bub" + (mine ? "" : " admin");
    const meta = document.createElement("div");
    meta.className = "fb-bub-meta";
    meta.textContent = (mine ? "You" : "Support") +
      (m.at ? " · " + String(m.at).replace("T", " ").slice(0, 19) : "");
    const body = document.createElement("div");
    body.textContent = m.text || "";
    bub.appendChild(meta);
    bub.appendChild(body);
    fbThreadMsgs.appendChild(bub);
  }
  fbThreadMsgs.scrollTop = fbThreadMsgs.scrollHeight;

  fbTicketActions.innerHTML = "";
  const act = document.createElement("button");
  act.type = "button";
  act.className = closed ? "fb-act-reopen" : "fb-act-close";
  act.textContent = closed ? "Reopen" : "Close ticket";
  act.onclick = () => fbSetStatus(closed ? "api/feedback/reopen" : "api/feedback/close");
  fbTicketActions.appendChild(act);

  fbThreadSend.textContent = closed ? "Reopen & Reply" : "Send Reply";
}

async function fbSetStatus(url) {
  if (!fbActiveThreadId) return;
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: fbActiveThreadId }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) {
      await fetchFeedbackThreads();
      renderFeedbackThread();
      renderFeedbackTicketList();
    }
  } catch (_) {}
}

function closeFeedbackThread() {
  fbActiveThreadId = null;
  fbThreadSheet.hidden = true;
  fbThreadMsg.value = "";
  fbThreadMsgCount.textContent = "0 / 1000";
  fbThreadReply.checked = false;
  fbThreadStatus.hidden = true;
  renderFeedbackTicketList();
}

fbThreadSend.onclick = async () => {
  const message = fbThreadMsg.value.trim();
  if (!message || !fbActiveThreadId) return;
  const t = fbFindThread(fbActiveThreadId);
  const closed = t && (t.status || "open") === "closed";
  fbThreadSend.disabled = true;
  fbThreadStatus.hidden = false;
  fbThreadStatus.className = "fb-status";
  fbThreadStatus.textContent = "Sending…";
  try {
    const r = await fetch("api/feedback/reply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        threadId: fbActiveThreadId,
        message,
        wantReply: fbThreadReply.checked,
        reopen: closed,
        device: await fbDevice(),
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) {
      fbThreadMsg.value = "";
      fbThreadMsgCount.textContent = "0 / 1000";
      fbThreadReply.checked = false;
      fbThreadStatus.hidden = true;
      await fetchFeedbackThreads();
      renderFeedbackThread();
      renderFeedbackTicketList();
      fbToast.textContent = (closed ? "Reopened & replied" : "Reply sent") +
        " — posted to " + fbActiveThreadId;
      fbToast.hidden = false;
      clearTimeout(fbToastTimer);
      fbToastTimer = setTimeout(() => { fbToast.hidden = true; }, 3000);
    } else {
      fbThreadStatus.textContent = j.error || "Send failed — try again.";
      fbThreadStatus.className = "fb-status err";
    }
  } catch (_) {
    fbThreadStatus.textContent = "Can't reach the bridge.";
    fbThreadStatus.className = "fb-status err";
  }
  fbThreadSend.disabled = false;
};
fbSheet.onclick = (e) => { if (e.target === fbSheet) fbSheet.hidden = true; };
fbThreadSheet.onclick = (e) => { if (e.target === fbThreadSheet) closeFeedbackThread(); };
fbMsg.oninput = () => { fbMsgCount.textContent = fbMsg.value.length + " / 1000"; };
fbThreadMsg.oninput = () => { fbThreadMsgCount.textContent = fbThreadMsg.value.length + " / 1000"; };
fbSend.onclick = async () => {
  const message = fbMsg.value.trim();
  if (!message) { fbNote("Write a message first.", "err"); return; }
  fbSend.disabled = true;
  fbNote("Sending…");
  try {
    const r = await fetch("api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subject: fbSubject.value.trim(),
        message,
        wantReply: fbReply.checked,
        name: "",
        device: await fbDevice(),
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) {
      fbSubject.value = ""; fbMsg.value = "";
      fbMsgCount.textContent = "0 / 1000";
      fbNote("Sent — thanks!", "ok");
      loadFeedbackThreads(); // new ticket joins the list
      setTimeout(() => { fbSheet.hidden = true; fbNote(""); }, 1400);
    } else {
      fbNote(j.error || "Send failed — try again.", "err");
    }
  } catch (_) {
    fbNote("Can't reach the bridge.", "err");
  }
  fbSend.disabled = false;
};
loadFeedbackMeta();
/* Refresh the unread dot while the settings sheet sits open. */
setInterval(() => { if (!menuSheet.hidden) loadFeedbackMeta(); }, 60000);

/* ---------- update banner ---------- */
/* Local VERSION vs the repo's latest GitHub release tag. Dismissal is
   per-device (localStorage) and per-tag, so the next release re-shows. */
const RELEASES_URL =
  "https://api.github.com/repos/mgrove99/devin-voice-bridge/releases/latest";
async function checkUpdate() {
  try {
    const r = await fetch(RELEASES_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!r.ok) return;
    const rel = await r.json();
    const tag = (rel.tag_name || rel.name || "").trim();
    const latest = tag.replace(/^v/i, "");
    const cur = ((lastStatus && lastStatus.release_version) || APP_VERSION).replace(/^v/i, "");
    if (!latest || latest === cur) return;
    const ln = parseFloat(latest), cn = parseFloat(cur);
    if (isFinite(ln) && isFinite(cn) && ln <= cn) return;
    if (localStorage.getItem("dvb_upd_hide_" + tag)) return;
    updText.textContent = "DevChat " + tag + " is available";
    updLink.href = rel.html_url || "#";
    updBanner.hidden = false;
    updDismiss.onclick = () => {
      localStorage.setItem("dvb_upd_hide_" + tag, "1");
      updBanner.hidden = true;
    };
  } catch (_) {}
}

/* ---------- boot ---------- */
$("aboutVer").textContent = "v" + APP_VERSION;
xlog("app boot v" + APP_VERSION + " standalone=" + STANDALONE_PWA + " host=" + location.host);
verifyAssets();
restoreDraft();
try {
  /* One-shot mic intent carried through an auto sign-in reload —
     consumed here so it can't arm the mic on a later manual open. */
  if (sessionStorage.getItem("dvb_resume_mic") === "1") {
    wantListening = true;
    paintMicUI();
    startMic();
  }
  sessionStorage.removeItem("dvb_resume_mic");
} catch (_) {}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("static/sw.js", { scope: "./" }).catch(() => {});
  /* Dead leftover registrations (e.g. an old default-scope /static/ worker
     or a reg whose install always failed) never control the page but keep
     stale caches around — drop them. */
  navigator.serviceWorker.getRegistrations().then((rs) =>
    rs.forEach((r) => {
      if (/\/static\/?$/.test(new URL(r.scope).pathname)) r.unregister();
    })
  ).catch(() => {});
}
loadModes();
loadModels();
loadWorkspaces();
pollState();
setInterval(pollState, 3000);
setInterval(() => setStatus(lastStatus), 1000);
/* Give the first poll a beat to land so release_version is fresh, then
   check for a newer GitHub release once an hour. */
setTimeout(checkUpdate, 5000);
setInterval(checkUpdate, 3600000);
