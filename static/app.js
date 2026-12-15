/* Devin Voice Bridge — mobile PWA front end.
   Voice in (Web Speech), full chat UI, TTS out on <spoken> tags. */

const $ = (id) => document.getElementById(id);
const chat = $("chat"), draft = $("draft"), statusBar = $("statusBar");
const micBtn = $("micBtn"), micLabel = $("micLabel"), modeBtn = $("modeBtn");
const sendBtn = $("sendBtn"), newBtn = $("newBtn"), wsBtn = $("wsBtn");
const modelBadge = $("modelBadge"), chatBtn = $("chatBtn");
const pickSheet = $("pickSheet"), pickTitle = $("pickTitle"), pickList = $("pickList");
const pickFilter = $("pickFilter");
const muteBtn = $("muteBtn"), stopSpeakBtn = $("stopSpeakBtn");
const replayBtn = $("replayBtn"), remicChk = $("remicChk");

let seenIds = new Set();
let lastSpoken = "";
let listening = false;
let wantListening = false;   // user intent — survives pauses while Devin works
let working = false;         // a devin turn is queued/running
let rec = null;
let voiceOn = true;
let lastStatus = {};

/* Chats: ?chat=c2 pins this window to a chat (two-window mode); otherwise
   the window follows the server's active chat. */
const PINNED_CHAT = new URLSearchParams(location.search).get("chat") || "";
let chatId = PINNED_CHAT;
let chatTitle = "";
let chatCatalog = [];

/* ---------- tiny markdown (enough for chat: code, bold, links, tables) ---------- */
function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
  h = h.replace(/(\d+)/g, (_, i) => `<pre><code>${esc(blocks[+i])}</code></pre>`);
  return h;
}

/* ---------- transcript ---------- */
function renderMsg(m) {
  if (seenIds.has(m.id)) return;
  seenIds.add(m.id);
  const div = document.createElement("div");
  div.className = "msg " + (m.role === "user" ? "user" : "devin");
  let text = m.text || "";
  if (m.role === "devin") {
    text = text.replace(/<spoken>[\s\S]*?<\/spoken>/gi, "").trim();
    div.innerHTML = md(text);
  } else {
    div.textContent = text;
  }
  chat.appendChild(div);
  chat.scrollTop = chat.scrollHeight;
}

async function pollState() {
  try {
    const url = "api/state" + (chatId ? "?chat=" + encodeURIComponent(chatId) : "");
    const s = await (await fetch(url)).json();
    lastStatus = s;
    chatId = s.chat || chatId;
    chatTitle = s.chat_title || "";
    chatCatalog = s.chats || [];
    setChatBtn();
    (s.transcript || []).forEach(renderMsg);
    working = s.busy;
    setStatus(s);
    if (s.mode && s.mode !== modeBtn.dataset.mode) setModeBtn(s.mode);
    if (s.model && s.model !== currentModelUid) { currentModelUid = s.model; setBadge(); }
    if (s.last_spoken) lastSpoken = s.last_spoken;
  } catch (_) { /* offline blip */ }
}

function setStatus(s) {
  if (s.busy && s.pending && s.pending.length) {
    const j = s.pending[0];
    const secs = Math.round(Date.now() / 1000 - j.started);
    statusBar.hidden = false;
    statusBar.innerHTML =
      `<span class="spin">●</span> Devin is ${j.status === "queued" ? "queued" : "working"}… ${secs}s` +
      (s.pending.length > 1 ? ` (+${s.pending.length - 1} more)` : "");
  } else {
    statusBar.hidden = true;
  }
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
  seenIds.clear();
  chat.innerHTML = "";
  pollState();
}

/* ---------- send + job poll ---------- */
async function send(text) {
  text = (text || "").trim();
  if (!text) return;
  draft.value = "";
  const r = await fetch("api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, chat: chatId }),
  });
  if (!r.ok) return;
  const { job_id } = await r.json();
  pollState();
  pollJob(job_id);
}

async function pollJob(jid) {
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    pollState();
    let j;
    try { j = await (await fetch("api/job/" + jid)).json(); }
    catch (_) { continue; }
    if (j.status === "done") {
      const spoken = j.spoken || sanitizeForSpeech(j.text || "");
      if (spoken) speak(spoken);
      else afterSpeech();
      return;
    }
    if (j.status === "cancelled") {
      setStatusText("Stopped.");
      return;
    }
    if (j.status === "error") {
      speak("Sorry, Devin hit an error. " + (j.error || "").slice(0, 160));
      return;
    }
  }
}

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
  if (words.length > 80) t = words.slice(0, 80).join(" ") + ". Details are in the chat.";
  return t;
}

function speak(text) {
  lastSpoken = text;
  if (!voiceOn) { afterSpeech(); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02;
    u.onend = u.onerror = () => afterSpeech();
    speechSynthesis.speak(u);
  } catch (_) { afterSpeech(); }
}

function afterSpeech() {
  if (wantListening && remicChk.checked) startMic();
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

function startMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { setStatusText("No speech recognition on this browser."); return; }
  if (rec) { try { rec.stop(); } catch (_) {} rec = null; }
  rec = new SR();
  rec.lang = "en-US";
  rec.continuous = true;
  rec.interimResults = true;
  let base = draft.value ? draft.value + " " : "";
  rec.onresult = (e) => {
    let final = "", interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim) draft.value = base + final + interim;
    if (final) {
      const whole = (base + final).trim();
      const cut = stripTrigger(whole);
      if (cut !== null) {
        base = "";
        send(cut);
      } else {
        base = whole + " ";
        draft.value = base;
      }
    }
  };
  rec.onend = () => {
    if (wantListening && !working) setTimeout(() => { if (wantListening) tryStart(); }, 350);
  };
  rec.onerror = () => {};
  tryStart();
}

function tryStart() { try { rec && rec.start(); } catch (_) {} }

function setMicUI(on) {
  listening = on;
  micBtn.classList.toggle("on", on);
  micBtn.setAttribute("aria-pressed", on ? "true" : "false");
  micLabel.textContent = on ? "Listening — tap to stop" : "Start listening";
  draft.classList.toggle("listening", on);
  draft.placeholder = on ? "Listening… say “send it” to send" : "Speak or type…";
}

function stopMic() {
  wantListening = false;
  if (rec) { try { rec.stop(); } catch (_) {} rec = null; }
  setMicUI(false);
}

function setStatusText(t) {
  statusBar.hidden = false;
  statusBar.textContent = t;
}

/* ---------- wiring ---------- */
micBtn.onclick = () => {
  if (listening || wantListening) { stopMic(); return; }
  wantListening = true;
  setMicUI(true);
  startMic();
};

sendBtn.onclick = () => send(draft.value);
draft.addEventListener("keydown", (e) => { if (e.key === "Enter") send(draft.value); });

muteBtn.onclick = () => {
  voiceOn = !voiceOn;
  muteBtn.textContent = voiceOn ? "🔊 Voice on" : "🔇 Muted";
  muteBtn.setAttribute("aria-pressed", voiceOn ? "false" : "true");
  if (!voiceOn) speechSynthesis.cancel();
};

stopSpeakBtn.onclick = async () => {
  speechSynthesis.cancel();
  /* Always POST — api/stop is idempotent (stopped:0 when idle), and a tap
     must never be a silent no-op even if the client state is stale. */
  setStatusText("Stopping Devin…");
  try {
    const r = await fetch("api/stop", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setStatusText(j.stopped ? "Stopped." : "Nothing running to stop.");
  } catch (_) {
    setStatusText("Could not reach the bridge to stop Devin.");
  }
  pollState();
  afterSpeech();
};
replayBtn.onclick = () => { if (lastSpoken) speak(lastSpoken); };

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
      b.onclick = () => { pickSheet.hidden = true; onPick(it); };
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
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") pickSheet.hidden = true;
});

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

function setBadge() {
  const m = modelCatalog.find((x) => x.uid === currentModelUid);
  modelBadge.textContent = m
    ? m.label + (m.tier ? " · " + m.tier : "")
    : currentModelUid || "Model…";
  modelBadge.className =
    "model-badge" + (m && m.tier ? " tier-" + tierClass(m.tier) : "");
}

modelBadge.onclick = () =>
  openSheet(
    "Model",
    modelCatalog.map((m) => ({ ...m, key: m.uid })),
    currentModelUid,
    (m) =>
      pickRow(
        esc(m.label) + (m.new ? ' <span class="chip new">NEW</span>' : "") +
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

newBtn.onclick = async () => {
  await fetch("api/new" + (chatId ? "?chat=" + encodeURIComponent(chatId) : ""), { method: "POST" });
  seenIds.clear();
  chat.innerHTML = "";
  lastSpoken = "";
  pollState();
};

/* ---------- chats ---------- */
function setChatBtn() {
  const n = (chatTitle || "").replace(/^chat\s*/i, "") || "?";
  chatBtn.textContent = "💬" + n;
  chatBtn.title = "Switch chat — " + (chatTitle || "…");
}

async function switchChat(c) {
  if (c.key === "__new") {
    try {
      c = await (await fetch("api/chats/new", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      })).json();
    } catch (_) { return; }
  }
  chatId = c.id || c.key;
  chatTitle = c.title || chatTitle;
  if (PINNED_CHAT) {
    history.replaceState(null, "", "?chat=" + encodeURIComponent(chatId));
  } else {
    await fetch("api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: chatId }),
    });
  }
  seenIds.clear();
  chat.innerHTML = "";
  setChatBtn();
  pollState();
}

chatBtn.onclick = () =>
  openSheet(
    "Chats",
    chatCatalog
      .map((c) => ({ key: c.id, title: c.title }))
      .concat([{ key: "__new", title: "＋ New chat" }]),
    chatId,
    (c) => pickRow(esc(c.title), c.key === "__new" ? "Start a fresh conversation" : ""),
    switchChat
  );

/* ---------- boot ---------- */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("static/sw.js", { scope: "./" }).catch(() => {});
}
loadModes();
loadModels();
loadWorkspaces();
pollState();
setInterval(pollState, 3000);
setInterval(() => setStatus(lastStatus), 1000);
