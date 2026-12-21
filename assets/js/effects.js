/* v4: hiệu ứng cuộn mượt, đầu trang đổi màu khi cuộn, ảnh trôi chậm */
(function () {
  "use strict";

  const revealAll = () => {
    document.body.classList.add("ready");
    document.querySelectorAll(".rv").forEach((el) => el.classList.add("in"));
  };
  // lưới an toàn: nếu có gì lỗi, sau 2,5 giây vẫn hiện hết nội dung
  setTimeout(revealAll, 2500);

  const top = document.querySelector(".topbar");
  const hero = document.getElementById("hero");
  const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
  const nativeParallax = window.CSS && CSS.supports("(animation-timeline: scroll()) and (animation-range: 0px 100vh)");
  let ticking = false;
  let lastPy = "";

  const updateScroll = () => {
    ticking = false;
    const y = scrollY;
    if (top) top.classList.toggle("solid", y > 40);
    if (hero && !nativeParallax && !motionQuery.matches && y < innerHeight) {
      const py = (y * 0.35).toFixed(1) + "px";
      if (py !== lastPy) {
        lastPy = py;
        hero.style.setProperty("--py", py);
      }
    }
  };
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateScroll);
    }
  };
  addEventListener("scroll", onScroll, { passive: true });
  updateScroll();

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }), { rootMargin: "0px 0px -12% 0px" });
    document.querySelectorAll(".rv").forEach((el) => io.observe(el));
    requestAnimationFrame(() => document.body.classList.add("ready"));

    // mục Dịch vụ có số liên hệ riêng: tạm ẩn thanh gọi dưới đáy khi mục này chiếm phần giữa màn hình
    const services = document.getElementById("dich-vu");
    const callBar = document.querySelector(".call-bar");
    if (services && callBar) {
      new IntersectionObserver((es) => {
        callBar.classList.toggle("is-hidden", es[es.length - 1].isIntersecting);
      }, { rootMargin: "-20% 0px -30% 0px" }).observe(services);
    }
  } else {
    revealAll();
  }
})();
