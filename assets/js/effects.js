/* v4: hiệu ứng cuộn mượt, đầu trang đổi màu khi cuộn, ảnh trôi chậm */
(function () {
  // lưới an toàn: nếu có gì lỗi, sau 2,5 giây vẫn hiện hết nội dung
  setTimeout(() => { document.body.classList.add("ready"); document.querySelectorAll(".rv").forEach((el) => el.classList.add("in")); }, 2500);
  const top = document.querySelector(".topbar");
  const hero = document.getElementById("hero");
  const still = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const onScroll = () => {
    const y = scrollY;
    top.classList.toggle("solid", y > 40);
    if (hero && !still && y < innerHeight) hero.style.setProperty("--py", (y * 0.35).toFixed(1) + "px");
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { rootMargin: "0px 0px -12% 0px" });
  document.querySelectorAll(".rv").forEach((el) => io.observe(el));
  requestAnimationFrame(() => document.body.classList.add("ready"));
})();
