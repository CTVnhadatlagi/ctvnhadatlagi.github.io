/* Lấy thêm lô đất bác Vũ và cô Hương nhập qua form (/nhap/) từ Google Sheet, gộp vào LISTINGS,
   rồi mới nạp bản đồ và danh sách. Mạng chậm quá 5 giây thì cứ hiện những lô có sẵn. */
(function () {
  "use strict";
  var API_URL = "https://script.google.com/macros/s/AKfycbw9oO-OhutsVEt3TwVQ56O-YRzeGjk8Oww_WNmMP2sSDjps049c5Jr4GfeQE17TCoW_/exec";
  var scripts = ["assets/js/map3d.js?v=20261222a", "assets/js/main.js?v=20261223a"];
  function loadSeq(i) {
    if (i >= scripts.length) return;
    var s = document.createElement("script");
    s.src = scripts[i]; s.async = false;
    s.onload = s.onerror = function () { loadSeq(i + 1); };
    document.body.appendChild(s);
  }
  var started = false;
  function start() { if (!started) { started = true; loadSeq(0); } }
  if (API_URL.indexOf("https://") !== 0 || !window.fetch) { start(); return; }
  var timer = setTimeout(start, 5000);
  fetch(API_URL).then(function (r) { return r.json(); }).then(function (d) {
    if (started || !d || !d.listings) return;
    var have = {};
    LISTINGS.forEach(function (x) { have[x.id] = 1; });
    d.listings.forEach(function (x) {
      if (have[x.id] || x.lat == null || x.lng == null) return; // chưa có vị trí thì chưa hiện
      LISTINGS.push(x);
    });
  }).catch(function () {}).then(function () { clearTimeout(timer); start(); });
})();
