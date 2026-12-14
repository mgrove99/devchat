/* Devin Voice Bridge — mobile PWA front end.
   Voice in (Web Speech), full chat UI, TTS out on <spoken> tags. */

const $ = (id) => document.getElementById(id);
const chat = $("chat"), draft = $("draft"), statusBar = $("statusBar");
const micBtn = $("micBtn"), micLabel = $("micLabel"), modeBtn = $("modeBtn");
const sendBtn = $("sendBtn"), newBtn = $("newBtn"), wsSel = $("wsSel");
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
    const s = await (await fetch("api/state")).json();
    lastStatus = s;
    (s.transcript || []).forEach(renderMsg);
    working = s.busy;
    setStatus(s);
    if (s.mode && s.mode !== modeBtn.dataset.mode) setModeBtn(s.mode);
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
async function loadWorkspaces() {
  const w = await (await fetch("api/workspaces")).json();
  wsSel.innerHTML = "";
  w.workspaces.forEach((p) => {
    const o = document.createElement("option");
    o.value = p;
    o.textContent = p.replace(/^C:\\Projects\\?/, "");
    if (p === w.current) o.selected = true;
    wsSel.appendChild(o);
  });
}

/* ---------- send + job poll ---------- */
async function send(text) {
  text = (text || "").trim();
  if (!text) return;
  draft.value = "";
  const r = await fetch("api/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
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

stopSpeakBtn.onclick = () => { speechSynthesis.cancel(); afterSpeech(); };
replayBtn.onclick = () => { if (lastSpoken) speak(lastSpoken); };

function setModeBtn(m) {
  modeBtn.dataset.mode = m;
  modeBtn.textContent = m === "ask" ? "ASK" : "BYPASS";
  modeBtn.className = "mode-btn " + m;
}
modeBtn.onclick = async () => {
  const next = (modeBtn.dataset.mode === "bypass") ? "ask" : "bypass";
  setModeBtn(next);
  await fetch("api/mode", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: next }),
  });
};

newBtn.onclick = async () => {
  await fetch("api/new", { method: "POST" });
  seenIds.clear();
  chat.innerHTML = "";
  lastSpoken = "";
  pollState();
};

wsSel.onchange = async () => {
  await fetch("api/workspace", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: wsSel.value }),
  });
  seenIds.clear();
  chat.innerHTML = "";
  pollState();
};

/* ---------- boot ---------- */
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("static/sw.js", { scope: "./" }).catch(() => {});
}
loadWorkspaces();
pollState();
setInterval(pollState, 3000);
setInterval(() => setStatus(lastStatus), 1000);
