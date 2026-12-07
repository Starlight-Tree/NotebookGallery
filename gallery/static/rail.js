// 一覧の「4 枚以上の段」を、矢印か横スワイプで無限に回す。
// 前後に同じカードの写し（inert）を置き、端に着いたら、同じ見た目の位置へ黙って戻す。幅 900px 未満は、CSS が折り返しのグリッドにする。
(function () {
  var wide = window.matchMedia("(min-width: 900px)");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.querySelectorAll(".rail.loop").forEach(function (rail) {
    var track = rail.querySelector(".track");
    var cards = Array.prototype.slice.call(track.children);
    function copies() {
      var box = document.createElement("div");
      box.className = "clones";
      box.setAttribute("inert", "");
      box.setAttribute("aria-hidden", "true");
      cards.forEach(function (c) { box.appendChild(c.cloneNode(true)); });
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
    if (wide.matches) jump(step() * cards.length);
    var timer;
    track.addEventListener("scroll", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (!wide.matches) return;
        var w = step() * cards.length, x = track.scrollLeft;
        if (x < w - 1) jump(x + w);
        else if (x >= 2 * w - 1) jump(x - w);
      }, 140);
    }, { passive: true });
    function go(dir) { track.scrollBy({ left: dir * step(), behavior: reduce.matches ? "auto" : "smooth" }); }
    rail.querySelector(".prev").addEventListener("click", function () { go(-1); });
    rail.querySelector(".next").addEventListener("click", function () { go(1); });
  });
})();
