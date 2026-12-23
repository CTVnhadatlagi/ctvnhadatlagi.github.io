(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollToEl = (el, opts = {}) => el && el.scrollIntoView(Object.assign({ behavior: reducedMotion() ? "auto" : "smooth" }, opts));

  // Cuộn khung bản đồ vào giữa vùng hiển thị, trừ thanh đầu trang và thanh gọi dưới màn nhỏ
  function scrollMapIntoView() {
    const el = $("#map");
    if (!el) return;
    const topbarEl = $("#topbar") || $(".topbar");
    const callBarEl = $(".call-bar");
    const topH = topbarEl ? topbarEl.getBoundingClientRect().height : 0;
    const botH = callBarEl && getComputedStyle(callBarEl).display !== "none" ? callBarEl.getBoundingClientRect().height : 0;
    const safeTop = topH + 12;
    const safeBottom = window.innerHeight - botH - 12;
    const r = el.getBoundingClientRect();
    if (r.top >= safeTop && r.bottom <= safeBottom) return;
    const avail = safeBottom - safeTop;
    const idealTop = avail >= r.height ? safeTop + (avail - r.height) / 2 : safeTop;
    const targetY = Math.max(0, window.scrollY + r.top - idealTop);
    window.scrollTo({ top: targetY, behavior: reducedMotion() ? "auto" : "smooth" });
  }

  // ---------- Định dạng ----------
  function fmtPrice(v) {
    if (v == null) return "Thỏa thuận";
    if (v >= 1e9) return (v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " tỷ";
    if (v >= 1e6) return Math.round(v / 1e6).toLocaleString("vi-VN") + " triệu";
    return v.toLocaleString("vi-VN") + " đ";
  }
  const fmtArea = (a) => (a == null ? "—" : a.toLocaleString("vi-VN") + " m²");
  const statusClass = (s) => (s === "Đã bán" ? "sold" : s === "Đã cọc" ? "deposit" : "");
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const img = (f) => (!f ? "" : /^https?:\/\//.test(f) ? esc(f) : "assets/img/" + encodeURIComponent(f));

  // ---------- Thông tin liên hệ ----------
  $$("[data-c]").forEach((el) => (el.textContent = CONTACT[el.dataset.c] || ""));
  $$("[data-tel]").forEach((a) => (a.href = "tel:" + CONTACT.phone));
  $$("[data-zalo]").forEach((a) => (a.href = "https://zalo.me/" + CONTACT.zalo));
  $("#gmaps").href = CONTACT.office
    ? `https://www.google.com/maps?q=${CONTACT.office.lat},${CONTACT.office.lng}`
    : "https://www.google.com/maps/search/" + encodeURIComponent(CONTACT.address);
  $("#year").textContent = new Date().getFullYear();

  // Menu mobile
  const topbar = $("#topbar") || $(".topbar");
  const menu = $("#menu");
  const burger = $("#burger");
  function setMenu(open) {
    menu.classList.toggle("open", open);
    if (topbar) topbar.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
  }
  burger.onclick = () => setMenu(!menu.classList.contains("open"));
  $$("#menu a").forEach((a) => (a.onclick = () => {
    const wasOpen = menu.classList.contains("open");
    setMenu(false);
    if (!wasOpen) return;
    const href = a.getAttribute("href");
    const target = href && href.startsWith("#") && href.length > 1 ? $(href) : null;
    const focusEl = target ? (target.querySelector("h1, h2, h3") || target) : burger;
    if (focusEl && focusEl !== burger && !focusEl.hasAttribute("tabindex")) focusEl.setAttribute("tabindex", "-1");
    if (focusEl) setTimeout(() => focusEl.focus({ preventScroll: true }), 0);
  }));
  matchMedia("(min-width: 1001px)").addEventListener("change", (e) => { if (e.matches) setMenu(false); });

  // Loại đất
  const typeSel = $("#f-type");
  LAND_TYPES.forEach((t) => typeSel.insertAdjacentHTML("beforeend", `<option>${esc(t)}</option>`));

  // ---------- Bản đồ (3D MapLibre, dự phòng Leaflet 2D) ----------
  // Thư viện bản đồ không tải được thì phần còn lại của web vẫn chạy
  let mapCtrl = null;
  try {
    if (typeof window.createLagiMap === "function") {
      mapCtrl = window.createLagiMap({
        sectionEl: $("#ban-do"),
        mapEl: $("#map"),
        modesEl: $("#map-modes"),
        captionEl: $("#map-caption"),
        imageryEl: $("#map-imagery"),
        contact: CONTACT,
        center: MAP_CENTER,
        fmtPrice,
        fmtArea,
        statusClass,
        esc,
        reducedMotion,
        onHighlight: highlight,
        onOpenDetail: openDetail,
      });
    }
  } catch (_) {
    mapCtrl = null;
  }
  if (mapCtrl) {
    $$("#map-modes button").forEach((b) => (b.onclick = () => mapCtrl.setMode(b.dataset.mode)));
  } else {
    $("#map").innerHTML = '<p class="empty">Chưa tải được bản đồ. Kiểm tra mạng rồi mở lại trang.</p>';
    $("#map-modes").hidden = true;
    const cap = $("#map-caption");
    if (cap) cap.hidden = true;
    const imgNote = $("#map-imagery");
    if (imgNote) imgNote.hidden = true;
  }

  // ---------- Lọc ----------
  function inRange(v, spec) {
    if (!spec) return true;
    if (v == null) return false;
    const [a, b] = spec.split("-");
    if (a === "0" && b) return v < +b;
    if (a && !b) return v > +a;
    return v >= +a && v <= +b;
  }

  function filtered() {
    const q = $("#q").value.trim().toLowerCase();
    const t = typeSel.value;
    const pr = $("#f-price").value;
    const ar = $("#f-area").value;
    let list = LISTINGS.filter((x) => {
      if (q && !`${x.id} ${x.title} ${x.location} ${x.description}`.toLowerCase().includes(q)) return false;
      if (t && x.type !== t) return false;
      if (!inRange(x.price, pr)) return false;
      if (!inRange(x.area, ar)) return false;
      return true;
    });
    const s = $("#sort").value;
    const num = (v, d) => (v == null ? d : v);
    if (s === "price-asc") list.sort((a, b) => num(a.price, Number.MAX_SAFE_INTEGER) - num(b.price, Number.MAX_SAFE_INTEGER));
    if (s === "price-desc") list.sort((a, b) => num(b.price, -1) - num(a.price, -1));
    if (s === "area-desc") list.sort((a, b) => num(b.area, -1) - num(a.area, -1));
    if (s === "new") list = list.slice().reverse().sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0));
    return list;
  }

  // ---------- Hiển thị ----------
  const zaloLink = (label) => `<a class="zalo-link" href="https://zalo.me/${esc(CONTACT.zalo)}" target="_blank" rel="noopener">${esc(label).replace(/ /g, "\u00A0")}</a>`;
  function render() {
    const list = filtered();
    const total = LISTINGS.length;
    // Chưa có lô thì ẩn ô tìm kiếm, sắp xếp và khung danh sách trống cạnh bản đồ
    $("#search").hidden = $("#sort").hidden = !total;
    const mapList = $("#map-list");
    const mapWrap = $(".map-wrap");
    mapList.hidden = !total;
    if (mapWrap) mapWrap.classList.toggle("solo", !total);
    if (mapCtrl) mapCtrl.resize();

    $("#count-text").innerHTML = total
      ? `${list.length} / ${total} lô đang hiển thị`
      : `Đang chọn lọc thêm lô mới · Nhắn ${zaloLink(`Zalo ${CONTACT.phoneDisplay}`)} để hỏi đất đang có nhé`;

    // Cập nhật khối lô và ghim trên bản đồ
    if (mapCtrl) mapCtrl.setLots(list);

    // Danh sách cạnh bản đồ
    mapList.innerHTML = list.length
      ? list.map((x) => `
        <button type="button" class="map-item" data-id="${esc(x.id)}">
          <b>${esc(x.title)}</b>
          <span class="price">${esc(fmtPrice(x.price))}</span><span class="muted">, ${esc(fmtArea(x.area))}${x.location ? ", " + esc(x.location) : ""}</span>
        </button>`).join("")
      : `<div class="empty">${total ? "Chưa có lô nào khớp lựa chọn này." : "Lô mới đang được đưa lên dần.<br>Nhắn " + zaloLink("Zalo " + CONTACT.phoneDisplay) + " để hỏi đất đang có nhé."}</div>`;

    // Lưới thẻ
    $("#grid").innerHTML = list.length
      ? list.map(card).join("")
      : `<div class="placeholder-card">
           <h3>${total ? "Chưa có lô nào khớp lựa chọn này" : "Hỏi sớm mấy lô đang có"}</h3>
           <p class="muted">${total ? "Bạn thử bỏ bớt điều kiện lọc, hoặc nhắn Zalo hỏi những lô mới chưa kịp đăng lên trang nhé." : "Ảnh thực tế và vị trí từng mảnh đất đang được cập nhật dần. Anh chị cứ nhắn Zalo hỏi trước, hợp ý thì hẹn ngày ra xem nhé."}</p>
           <p style="margin-top:14px"><a class="btn btn-zalo" href="https://zalo.me/${esc(CONTACT.zalo)}" target="_blank" rel="noopener">Nhắn Zalo ${esc(CONTACT.phoneDisplay)}</a></p>
         </div>`;
  }

  function card(x) {
    const cover = x.images && x.images[0];
    return `
      <article class="card">
        <div class="card-img">
          ${cover ? `<img src="${img(cover)}" alt="${esc(x.title)}" loading="lazy" decoding="async">` : "Chưa có ảnh"}
          <span class="badge ${statusClass(x.status)}">${esc(x.status || "Đang bán")}</span>
        </div>
        <div class="card-body">
          <h3><button type="button" class="card-btn" data-open="${esc(x.id)}">${esc(x.title)}</button></h3>
          <div class="card-price">${esc(fmtPrice(x.price))}</div>
          <div class="meta">
            <span>${esc(fmtArea(x.area))}</span>
            ${x.front ? `<span>Ngang ${esc(x.front)} m</span>` : ""}
            <span>${esc(x.location)}</span>
          </div>
        </div>
      </article>`;
  }

  function highlight(id) {
    $$(".map-item").forEach((el) => el.classList.toggle("active", el.dataset.id === id));
    const el = $(`.map-item[data-id="${CSS.escape(id)}"]`);
    const list = $("#map-list");
    if (el && list) {
      const lr = list.getBoundingClientRect();
      const er = el.getBoundingClientRect();
      if (er.top < lr.top) list.scrollTop += er.top - lr.top;
      else if (er.bottom > lr.bottom) list.scrollTop += er.bottom - lr.bottom;
    }
  }

  // ---------- Chi tiết (native <dialog> giữ focus và trả focus tự động) ----------
  const modal = $("#modal");
  function openDetail(id) {
    const x = LISTINGS.find((l) => l.id === id);
    if (!x) return;
    const pics = (x.images || []).map((f) => `<img src="${img(f)}" alt="${esc(x.title)}" loading="lazy" decoding="async">`).join("");
    const people = LOT_CONTACTS[x.contact] || LOT_CONTACTS.vu;
    const msg = (p) => `Chào ${p.greet}, mình muốn hỏi thêm về lô ${x.id} (${x.title}) ạ.`;
    // Lô của riêng bác Vũ giữ nút như cũ; lô của cô Hương hoặc đất chung thì ghi rõ từng người
    const onlyVu = people.length === 1 && people[0] === PEOPLE.vu;
    $("#modal-body").innerHTML = `
      ${pics ? `<div class="gallery">${pics}</div>` : ""}
      <div class="detail">
        <span class="badge ${statusClass(x.status)}">${esc(x.status || "Đang bán")}</span>
        <h1 id="modal-title">${esc(x.title)}</h1>
        <div class="card-price" style="font-size:1.5rem">${esc(fmtPrice(x.price))}</div>
        <table>
          <tr><th scope="row">Mã lô</th><td>${esc(x.id)}</td></tr>
          <tr><th scope="row">Loại đất</th><td>${esc(x.type)}</td></tr>
          <tr><th scope="row">Diện tích</th><td>${esc(fmtArea(x.area))}</td></tr>
          ${x.front ? `<tr><th scope="row">Mặt tiền</th><td>${esc(x.front)} m</td></tr>` : ""}
          ${x.price && x.area ? `<tr><th scope="row">Đơn giá</th><td>${esc(fmtPrice(Math.round(x.price / x.area)))}/m²</td></tr>` : ""}
          <tr><th scope="row">Khu vực</th><td>${esc(x.location)}</td></tr>
          <tr><th scope="row">Pháp lý</th><td>${esc(x.legal || "Liên hệ")}</td></tr>
        </table>
        <p>${esc(x.description)}</p>
        ${onlyVu ? "" : `<div class="lot-people">
          <h2>${people.length > 1 ? "Hỏi lô này, gặp ai cũng được" : "Liên hệ hỏi lô này"}</h2>
          ${people.map((p) => `<div class="lot-person">
            <p><b>${esc(p.name)}</b><span>${esc(p.phoneDisplay)}</span></p>
            <div class="lot-actions">
              <a class="btn btn-zalo" href="https://zalo.me/${esc(p.zalo)}" target="_blank" rel="noopener" data-copy="${esc(msg(p))}" aria-label="Nhắn Zalo ${esc(p.name)}">Zalo</a>
              <a class="btn btn-primary" href="tel:${esc(p.phone)}" aria-label="Gọi ${esc(p.name)}, ${esc(p.phoneDisplay)}">Gọi</a>
            </div>
          </div>`).join("")}
        </div>`}
        <div class="contact-btns">
          ${onlyVu ? `<a class="btn btn-zalo" href="https://zalo.me/${esc(CONTACT.zalo)}" target="_blank" rel="noopener" data-copy="${esc(msg(people[0]))}">Nhắn Zalo hỏi lô này</a>
          <a class="btn btn-ghost" href="tel:${esc(CONTACT.phone)}">Gọi ${esc(CONTACT.phoneDisplay)}</a>` : ""}
          ${x.lat != null && x.lng != null ? `<a class="btn btn-ghost" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${encodeURIComponent(x.lat)},${encodeURIComponent(x.lng)}">Chỉ đường</a>` : ""}
          <button class="btn btn-ghost" type="button" data-share="${esc(x.id)}">Chia sẻ lô này</button>
        </div>
      </div>`;
    if (!modal.open) modal.showModal();
    $("#modal-close").focus();
  }
  function closeDetail() {
    if (modal.open) modal.close();
  }
  // Fallback đóng khi nhấn nền ngoài cho trình duyệt chưa hỗ trợ dialog[closedby] (vd Safari)
  if (window.HTMLDialogElement && !("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const r = modal.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    modal.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    modal.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) closeDetail(); });
  }

  // Link riêng từng lô để đăng Facebook/Zalo: dia-chi-web/?lo=LG001
  function shareLot(btn) {
    const x = LISTINGS.find((l) => l.id === btn.dataset.share);
    if (!x) return;
    const url = location.href.split(/[?#]/)[0] + "?lo=" + encodeURIComponent(x.id);
    if (navigator.share) { navigator.share({ title: x.title, url }).catch(() => {}); return; }
    const done = () => (btn.textContent = "Đã chép link");
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => prompt("Chép link này:", url));
    else prompt("Chép link này:", url);
  }

  // ---------- Sự kiện ----------
  document.addEventListener("click", (e) => {
    const open = e.target.closest("[data-open]");
    if (open) { e.preventDefault(); openDetail(open.dataset.open); return; }
    const item = e.target.closest(".map-item");
    if (item) {
      const id = item.dataset.id;
      if (mapCtrl && mapCtrl.focusLot(id)) {
        highlight(id);
        scrollMapIntoView();
      } else {
        openDetail(id);
      }
      return;
    }
    const sh = e.target.closest("[data-share]");
    if (sh) shareLot(sh);
    const cp = e.target.closest("[data-copy]");
    if (cp && navigator.clipboard) navigator.clipboard.writeText(cp.dataset.copy).catch(() => {});
  });
  $("#modal-close").onclick = closeDetail;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu.classList.contains("open")) { setMenu(false); burger.focus(); }
  });

  $("#search").onsubmit = (e) => { e.preventDefault(); render(); scrollToEl($("#ban-do")); };
  ["#f-type", "#f-price", "#f-area", "#sort"].forEach((s) => $(s).addEventListener("change", render));
  $("#q").addEventListener("input", render);

  $("#lead-form").onsubmit = (e) => {
    e.preventDefault();
    const text = `Chào anh Vũ, mình là ${$("#l-name").value} (${$("#l-phone").value}). Mình đang tìm ${$("#l-need").value || "đất ở La Gi"} ạ.`;
    const zalo = "https://zalo.me/" + CONTACT.zalo;
    const go = () => { if (!window.open(zalo, "_blank")) location.href = zalo; };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { alert("Đã chép sẵn lời nhắn rồi, bạn chỉ cần dán vào khung chat Zalo là xong nhé!"); go(); }, () => { alert("Mở Zalo lên, bạn cứ nhắn khu vực và tầm tiền đang tìm nhé."); go(); });
    else { alert("Mở Zalo lên, bạn cứ nhắn khu vực và tầm tiền đang tìm nhé."); go(); }
  };

  render();
  const lot = new URLSearchParams(location.search).get("lo");
  if (lot && LISTINGS.some((l) => l.id === lot)) openDetail(lot);
  else if (lot) {
    $("#count-text").textContent = "Lô " + lot + " hiện không còn đăng trên trang. Bạn xem thử các lô khác bên dưới hoặc gọi hỏi nhé.";
    $("#ban-do").scrollIntoView();
  }
})();

