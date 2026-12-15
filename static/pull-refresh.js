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
  var startY = 0, startX = 0, pulling = false, ready = false, ind = null;

  function chat() { return document.getElementById("chat"); }

  function reset() {
    pulling = false;
    ready = false;
    if (ind) {
      ind.style.transform = "";
      ind.classList.remove("ptr-ready");
      ind.textContent = "↓";
    }
  }

  function onStart(e) {
    var c = chat();
    if (!c || c.scrollTop > 0 || e.touches.length !== 1) return;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    pulling = true;
    ready = false;
  }

  function onMove(e) {
    if (!pulling) return;
    var c = chat();
    var dy = e.touches[0].clientY - startY;
    var dx = Math.abs(e.touches[0].clientX - startX);
    if (dy <= 0 || dx > dy || (c && c.scrollTop > 0)) { reset(); return; }
    if (e.cancelable) e.preventDefault();
    var pull = Math.min(dy, MAX_PULL);
    ready = dy > THRESHOLD;
    ind.style.transform = "translateX(-50%) translateY(" + (pull - 56) + "px)";
    ind.classList.toggle("ptr-ready", ready);
    ind.textContent = ready ? "↻" : "↓";
  }

  function onEnd() {
    if (!pulling) return;
    if (ready) {
      ind.textContent = "…";
      location.reload();
      return;
    }
    reset();
  }

  document.addEventListener("DOMContentLoaded", function () {
    ind = document.createElement("div");
    ind.id = "ptr";
    ind.className = "ptr";
    ind.textContent = "↓";
    document.body.appendChild(ind);
    var c = chat();
    if (!c) return;
    c.addEventListener("touchstart", onStart, { passive: true });
    c.addEventListener("touchmove", onMove, { passive: false });
    c.addEventListener("touchend", onEnd, { passive: true });
    c.addEventListener("touchcancel", reset, { passive: true });
  });
})();
