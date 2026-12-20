/* Pull-to-refresh for the standalone PWA.
 * Chrome disables the native pull-down reload in display:standalone (no
 * browser chrome), so the chat scroller gets its own gesture: pull down
 * while scrolled to the top past the threshold, release -> reload.
 * The SW is network-first, so reload always fetches fresh state/UI.
 */
(function () {
  "use strict";
  var THRESHOLD = 90;
  var MAX_PULL = 140;
  var startY = 0, startX = 0, pulling = false, ready = false, ind = null, moved = false;
  var pullFromChrome = false;   // pull armed on the header — chat scroll pos is irrelevant

  /* Same /api/client-log pipe app.js uses — temporary diagnostics so
     bridge.log shows which stage of the pull gesture survives. */
  function plog(line) {
    try {
      fetch("api/client-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ line: "ptr " + line }),
      }).catch(function () {});
    } catch (_) {}
  }

  function chat() { return document.getElementById("chat"); }

  var ico = null;

  function reset() {
    pulling = false;
    ready = false;
    if (ind) {
      ind.style.transform = "";
      ind.classList.remove("ptr-ready");
      if (ico) { ico.classList.remove("ptr-spin"); ico.textContent = "↓"; }
    }
  }

  function onStart(e) {
    var c = chat();
    if (!c) return;
    /* Pulls that start on an open overlay (composer, picker sheets,
       switch veil) belong to it — don't hijack them. */
    if (e.target && e.target.closest &&
        e.target.closest(".composer-veil, .sheet-veil, .switch-veil")) return;
    if (e.touches.length !== 1) return;
    /* Two arming zones: the fixed chrome (brand bar, toolbar, status
       line) always counts — it can't scroll, so a pull starting there
       can only mean "refresh". Inside the chat list the pull still
       requires the chat at the top, or it fights normal scrolling. */
    var onChrome = !!(e.target && e.target.closest &&
        e.target.closest(".topwrap, .status-bar"));
    plog("ts st=" + c.scrollTop + (onChrome ? " chrome" : ""));
    if (!onChrome && c.scrollTop > 8) return;
    pullFromChrome = onChrome;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    pulling = true;
    ready = false;
    moved = false;
  }

  function onMove(e) {
    if (!pulling) return;
    var c = chat();
    var dy = e.touches[0].clientY - startY;
    var dx = Math.abs(e.touches[0].clientX - startX);
    if (!moved) {
      moved = true;
      plog("move dy=" + Math.round(dy) + " cancelable=" + e.cancelable + " st=" + (c ? c.scrollTop : -1));
    }
    /* Abort only on a clearly-horizontal drag (dx>60 and dominant) or an
       upward flick — the old dx>dy test killed slightly-angled pulls. */
    if (dy <= 0 || (dx > 60 && dx > dy) || (!pullFromChrome && c && c.scrollTop > 0)) {
      plog("abort dy=" + Math.round(dy) + " dx=" + Math.round(dx) + " st=" + (c ? c.scrollTop : -1));
      reset(); return;
    }
    if (e.cancelable) e.preventDefault();
    var pull = Math.min(dy, MAX_PULL);
    var wasReady = ready;
    ready = dy > THRESHOLD;
    /* reload() races the end-line's POST and eats it — log the threshold
       crossing now so a successful refresh still shows up in bridge.log. */
    if (ready && !wasReady) plog("ready dy=" + Math.round(dy));
    ind.style.transform = "translateX(-50%) translateY(" + (pull - 56) + "px)";
    ind.classList.toggle("ptr-ready", ready);
    ico.textContent = ready ? "↻" : "↓";
    ico.classList.toggle("ptr-spin", ready); // circle spins the moment it's armed
  }

  function onEnd() {
    if (!pulling) return;
    plog("end ready=" + ready);
    if (ready) {
      /* Hold the circle on screen and keep it spinning through the
         reload — the old "…" swap made the refresh cue vanish the
         instant your finger lifted. */
      ind.style.transform = "translateX(-50%) translateY(20px)";
      ind.classList.add("ptr-ready");
      ico.textContent = "↻";
      ico.classList.add("ptr-spin");
      /* softReload lets a pending SW update take over first — the old
         worker could swallow this navigation into its cache fallback. */
      if (window.softReload) window.softReload();
      else location.reload();
      return;
    }
    reset();
  }

  function onCancel() { plog("touchcancel"); reset(); }

  document.addEventListener("DOMContentLoaded", function () {
    ind = document.createElement("div");
    ind.id = "ptr";
    ind.className = "ptr";
    ind.innerHTML = '<span class="ptr-ico">↓</span>';
    ico = ind.firstChild;
    document.body.appendChild(ind);
    var c = chat();
    if (!c) return;
    /* Listen on document, not .chat: with the page pinned (overflow
       hidden) Chrome wasn't delivering the gesture to the scroller at
       all. Document-level capture sees every touch regardless of which
       element the browser claims it for. */
    document.addEventListener("touchstart", onStart, { passive: true, capture: true });
    document.addEventListener("touchmove", onMove, { passive: false, capture: true });
    document.addEventListener("touchend", onEnd, { passive: true, capture: true });
    document.addEventListener("touchcancel", onCancel, { passive: true, capture: true });
  });
})();
