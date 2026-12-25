// 一覧の動き。(1) 「4 枚以上の段」を、矢印か横スワイプで無限に回す。見出しを押すと、その種類の全カードを全展開する（もう一度押すと戻る）。(2) 切れている題に触れると、全文を出す。
// 前後に同じカードの写し（マウスでは押せる。キーボードと読み上げからは除く）を置き、端に着いたら、同じ見た目の位置へ黙って戻す。幅 900px 未満は、CSS が折り返しのグリッドにする。
(function () {
  var wide = window.matchMedia("(min-width: 900px)");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.querySelectorAll(".rail.loop").forEach(function (rail) {
    var track = rail.querySelector(".track");
    var cards = Array.prototype.slice.call(track.children);
    function copies() {
      var box = document.createElement("div");
      box.className = "clones";
      box.setAttribute("aria-hidden", "true");
      cards.forEach(function (c) { box.appendChild(c.cloneNode(true)).setAttribute("tabindex", "-1"); });
      return box;
    }
    track.insertBefore(copies(), track.firstChild);
    track.appendChild(copies());
    function step() {
      return cards[0].getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
    }
    function jump(x) {
      track.style.scrollSnapType = "none";
      track.scrollLeft = x;
      requestAnimationFrame(function () { track.style.scrollSnapType = ""; });
    }
    function toFirst() { if (wide.matches && !rail.classList.contains("open")) jump(step() * cards.length); }
    toFirst();
    wide.addEventListener("change", toFirst); // 狭い幅で開いてから広げると、左端（写しの先頭）から始まり「前へ」で動かないので、合わせ直す
    var timer;
    track.addEventListener("scroll", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!wide.matches || rail.classList.contains("open")) return;
        var w = step() * cards.length, x = track.scrollLeft;
        if (x < w - 1) jump(x + w);
        else if (x >= 2 * w - 1) jump(x - w);
      }, 140);
    }, { passive: true });
    function go(dir) { track.scrollBy({ left: dir * step(), behavior: reduce.matches ? "auto" : "smooth" }); }
    var toggle = rail.parentNode.querySelector(".gt");
    toggle.addEventListener("click", function () {
      var open = rail.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (!open) toFirst();
    });
    rail.querySelector(".prev").addEventListener("click", function () { go(-1); });
    rail.querySelector(".next").addEventListener("click", function () { go(1); });
  });
})();

// 切れている題（1 行で「…」になったもの）に触れる・フォーカスすると、全文を、その下（入らなければ上）に出す。
(function () {
  var tip = document.createElement("div");
  tip.className = "tip";
  tip.setAttribute("aria-hidden", "true");
  document.body.appendChild(tip);
  function hide() { tip.classList.remove("on"); }
  function show(card) {
    var t = card.querySelector("h2, h3");
    if (!t || t.scrollWidth <= t.clientWidth) { hide(); return; }
    tip.textContent = t.textContent;
    var a = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    tip.style.left = Math.max(8, Math.min(a.left, vw - w - 8)) + "px";
    tip.style.top = (a.bottom + 6 + h + 8 <= vh ? a.bottom + 6 : Math.max(8, a.top - 6 - h)) + "px";
    tip.classList.add("on");
  }
  function onEnter(e) {
    var card = e.target.closest && e.target.closest(".card");
    if (card) show(card); else hide();
  }
  document.addEventListener("mouseover", onEnter);
  document.addEventListener("focusin", onEnter);
  document.addEventListener("focusout", hide);
  window.addEventListener("scroll", hide, true);
})();
