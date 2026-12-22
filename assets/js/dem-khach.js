/* Đếm khách bằng Google Analytics 4. Xem số liệu: https://analytics.google.com
   Không gắn file này vào /nhap/ vì link của trang đó có mã riêng sau dấu #. */
(function () {
  "use strict";
  var MA_DO = "G-YRK15EY7TL"; // mã đo dạng G-XXXXXXXXXX, để trống thì không đếm
  if (!MA_DO || location.hostname !== "ctvnhadatlagi.dev") return; // xem thử trên máy thì không đếm

  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());
  gtag("config", MA_DO, {
    page_location: location.origin + location.pathname + location.search, // bỏ phần sau dấu #
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + MA_DO;
  document.head.appendChild(s);

  var NGUOI = { "0987402944": "co_huong", "0904786261": "chu_nhu" };
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="https://zalo.me/"], a[href^="tel:"]');
    if (!a) return;
    var so = a.getAttribute("href").replace(/\D/g, "");
    gtag("event", a.protocol === "tel:" ? "bam_goi" : "bam_zalo", { nguoi_nhan: NGUOI[so] || "bac_vu" });
  }, true);
  // Khung "để lại lời nhắn" mở Zalo bằng JS nên đếm riêng, không gửi tên hay số của khách.
  document.addEventListener("submit", function (e) {
    if (e.target.id === "lead-form") gtag("event", "bam_zalo", { nguoi_nhan: "bac_vu" });
  }, true);
})();
