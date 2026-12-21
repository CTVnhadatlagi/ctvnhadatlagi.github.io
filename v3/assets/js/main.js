(function () {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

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
  const img = (f) => (f ? "assets/img/" + encodeURIComponent(f) : "");

  // ---------- Thông tin liên hệ ----------
  $$("[data-c]").forEach((el) => (el.textContent = CONTACT[el.dataset.c] || ""));
  $$("[data-tel]").forEach((a) => (a.href = "tel:" + CONTACT.phone));
  $$("[data-zalo]").forEach((a) => (a.href = "https://zalo.me/" + CONTACT.zalo));
  $("#gmaps").href = CONTACT.office
    ? `https://www.google.com/maps?q=${CONTACT.office.lat},${CONTACT.office.lng}`
    : "https://www.google.com/maps/search/" + encodeURIComponent(CONTACT.address);
  $("#year").textContent = new Date().getFullYear();

  // Menu mobile
  $("#burger").onclick = (e) => e.currentTarget.setAttribute("aria-expanded", String($("#menu").classList.toggle("open")));
  $$("#menu a").forEach((a) => (a.onclick = () => { $("#menu").classList.remove("open"); $("#burger").setAttribute("aria-expanded", "false"); }));

  // Loại đất
  const typeSel = $("#f-type");
  LAND_TYPES.forEach((t) => typeSel.insertAdjacentHTML("beforeend", `<option>${esc(t)}</option>`));

  // ---------- Bản đồ ----------
  // Thư viện bản đồ không tải được thì phần còn lại của web vẫn chạy
  let map = null, layer = null;
  if (window.L) {
  map = L.map("map", { scrollWheelZoom: false }).setView([MAP_CENTER.lat, MAP_CENTER.lng], MAP_CENTER.zoom);
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const tile = (name, opt) => L.tileLayer(ESRI + name + "/MapServer/tile/{z}/{y}/{x}", Object.assign({ maxZoom: 19, maxNativeZoom: 17, attribution: "© Esri" }, opt));
  const sat = tile("World_Imagery");
  const roads = tile("Reference/World_Transportation", { zIndex: 5 });
  const names = tile("Reference/World_Boundaries_and_Places", { zIndex: 6 });
  const street = tile("World_Street_Map");
  const MODES = { mix: [sat, roads, names], sat: [sat], map: [street] };
  function setMode(mode) {
    [sat, roads, names, street].forEach((l) => map.removeLayer(l));
    MODES[mode].forEach((l) => l.addTo(map));
    $$("#map-modes button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  }
  $$("#map-modes button").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  setMode("mix");
  map.on("click", () => map.scrollWheelZoom.enable());

  if (CONTACT.office) {
    L.marker([CONTACT.office.lat, CONTACT.office.lng], {
      icon: L.divIcon({ className: "", html: '<span class="pin office">Văn phòng</span>' }),
    }).addTo(map).bindPopup(`<b>${esc(CONTACT.name)}</b><br>${esc(CONTACT.address)}`);
  }
  layer = L.layerGroup().addTo(map);
  } else {
    $("#map").innerHTML = '<p class="empty">Chưa tải được bản đồ. Kiểm tra mạng rồi mở lại trang.</p>';
    $("#map-modes").hidden = true;
  }
  const markers = {};

  // ---------- Lọc ----------
  function range(v) {
    if (!v) return null;
    const [a, b] = v.split("-");
    return [a ? +a : -Infinity, b ? +b : Infinity];
  }

  function filtered() {
    const q = $("#q").value.trim().toLowerCase();
    const t = typeSel.value;
    const pr = range($("#f-price").value);
    const ar = range($("#f-area").value);
    let list = LISTINGS.filter((x) => {
      if (q && !`${x.id} ${x.title} ${x.location} ${x.description}`.toLowerCase().includes(q)) return false;
      if (t && x.type !== t) return false;
      if (pr && (x.price == null || x.price < pr[0] || x.price >= pr[1])) return false;
      if (ar && (x.area == null || x.area < ar[0] || x.area >= ar[1])) return false;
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
  function render() {
    const list = filtered();
    const total = LISTINGS.length;
    // Chưa có lô thì ẩn ô tìm kiếm và sắp xếp
    $("#search").hidden = $("#sort").hidden = !total;

    $("#count-text").textContent = total
      ? `${list.length} / ${total} lô đang hiển thị`
      : "Lô mới đang được cập nhật";

    // Ghim bản đồ
    if (layer) layer.clearLayers();
    Object.keys(markers).forEach((k) => delete markers[k]);
    const pts = [];
    list.forEach((x) => {
      if (!map || x.lat == null || x.lng == null) return;
      const m = L.marker([x.lat, x.lng], {
        icon: L.divIcon({ className: "", html: `<span class="pin ${statusClass(x.status)}">${esc(fmtPrice(x.price))}</span>` }),
      }).addTo(layer);
      m.bindPopup(`<b>${esc(x.title)}</b><br>${esc(fmtArea(x.area))}, ${esc(fmtPrice(x.price))}<br><a href="#" data-open="${esc(x.id)}">Xem chi tiết</a>`);
      m.on("click", () => highlight(x.id));
      markers[x.id] = m;
      pts.push([x.lat, x.lng]);
    });
    if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
    else if (pts.length === 1) map.setView(pts[0], 16);

    // Danh sách cạnh bản đồ
    $("#map-list").innerHTML = list.length
      ? list.map((x) => `
        <div class="map-item" role="button" tabindex="0" data-id="${esc(x.id)}">
          <b>${esc(x.title)}</b>
          <span class="price">${esc(fmtPrice(x.price))}</span><span class="muted">, ${esc(fmtArea(x.area))}, ${esc(x.location)}</span>
        </div>`).join("")
      : `<div class="empty">${total ? "Không có lô phù hợp bộ lọc." : "Chưa có lô đất nào.<br>Gọi <b>" + esc(CONTACT.phoneDisplay) + "</b> để hỏi lô đang có."}</div>`;

    // Lưới thẻ
    $("#grid").innerHTML = list.length
      ? list.map(card).join("")
      : `<div class="placeholder-card">
           <h3>${total ? "Không tìm thấy lô phù hợp" : "Hỏi trước lô đang bán"}</h3>
           <p class="muted">${total ? "Thử bỏ bớt điều kiện lọc, hoặc gọi để hỏi lô chưa đăng." : "Hình và vị trí từng lô đang được đưa lên. Gọi để nghe giá và hẹn đi xem ngay."}</p>
           <p style="margin-top:14px"><a class="btn btn-call" href="tel:${esc(CONTACT.phone)}">Gọi ${esc(CONTACT.phoneDisplay)}</a></p>
         </div>`;
  }

  function card(x) {
    const cover = x.images && x.images[0];
    return `
      <article class="card" role="button" tabindex="0" data-open="${esc(x.id)}">
        <div class="card-img" style="${cover ? `background-image:url('${img(cover)}')` : ""}">
          ${cover ? "" : "Chưa có ảnh"}
          <span class="badge ${statusClass(x.status)}">${esc(x.status || "Đang bán")}</span>
        </div>
        <div class="card-body">
          <h3>${esc(x.title)}</h3>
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
    if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  // ---------- Chi tiết ----------
  function openDetail(id) {
    const x = LISTINGS.find((l) => l.id === id);
    if (!x) return;
    const pics = (x.images || []).map((f) => `<img src="${img(f)}" alt="${esc(x.title)}" loading="lazy">`).join("");
    const msg = `Chào anh Vũ, tôi quan tâm lô ${x.id} - ${x.title}`;
    $("#modal-body").innerHTML = `
      ${pics ? `<div class="gallery">${pics}</div>` : ""}
      <div class="detail">
        <span class="badge ${statusClass(x.status)}" style="position:static">${esc(x.status || "Đang bán")}</span>
        <h2 style="margin:10px 0 4px">${esc(x.title)}</h2>
        <div class="card-price" style="font-size:1.5rem">${esc(fmtPrice(x.price))}</div>
        <table>
          <tr><td>Mã lô</td><td>${esc(x.id)}</td></tr>
          <tr><td>Loại đất</td><td>${esc(x.type)}</td></tr>
          <tr><td>Diện tích</td><td>${esc(fmtArea(x.area))}</td></tr>
          ${x.front ? `<tr><td>Mặt tiền</td><td>${esc(x.front)} m</td></tr>` : ""}
          ${x.price && x.area ? `<tr><td>Đơn giá</td><td>${esc(fmtPrice(Math.round(x.price / x.area)))}/m²</td></tr>` : ""}
          <tr><td>Khu vực</td><td>${esc(x.location)}</td></tr>
          <tr><td>Pháp lý</td><td>${esc(x.legal || "Liên hệ")}</td></tr>
        </table>
        <p>${esc(x.description)}</p>
        <div class="contact-btns">
          <a class="btn btn-call" href="tel:${esc(CONTACT.phone)}">Gọi ${esc(CONTACT.phoneDisplay)}</a>
          <a class="btn btn-zalo" href="https://zalo.me/${esc(CONTACT.zalo)}" target="_blank" rel="noopener" data-copy="${esc(msg)}">Nhắn Zalo</a>
          ${x.lat != null && x.lng != null ? `<a class="btn btn-ghost" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${x.lat},${x.lng}">Chỉ đường</a>` : ""}
          <button class="btn btn-ghost" type="button" data-share="${esc(x.id)}">Chia sẻ lô này</button>
        </div>
      </div>`;
    $("#modal").hidden = false;
    document.body.style.overflow = "hidden";
    $("#modal-close").focus();
  }
  function closeDetail() {
    $("#modal").hidden = true;
    document.body.style.overflow = "";
  }

  // Link riêng từng lô để đăng Facebook/Zalo: dia-chi-web/?lo=LG001
  function shareLot(btn) {
    const x = LISTINGS.find((l) => l.id === btn.dataset.share);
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
    if (item && !markers[item.dataset.id]) { openDetail(item.dataset.id); return; }
    if (item) {
      const m = markers[item.dataset.id];
      map.setView(m.getLatLng(), 17);
      m.openPopup();
      highlight(item.dataset.id);
      $("#ban-do").scrollIntoView({ behavior: "smooth" });
    }
    const sh = e.target.closest("[data-share]");
    if (sh) shareLot(sh);
    const cp = e.target.closest("[data-copy]");
    if (cp && navigator.clipboard) navigator.clipboard.writeText(cp.dataset.copy).catch(() => {});
  });
  $("#modal-close").onclick = closeDetail;
  $("#modal").onclick = (e) => { if (e.target.id === "modal") closeDetail(); };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDetail();
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".card, .map-item")) { e.preventDefault(); e.target.click(); }
  });

  $("#search").onsubmit = (e) => { e.preventDefault(); render(); $("#ban-do").scrollIntoView({ behavior: "smooth" }); };
  ["#f-type", "#f-price", "#f-area", "#sort"].forEach((s) => $(s).addEventListener("change", render));
  $("#q").addEventListener("input", render);

  $("#lead-form").onsubmit = (e) => {
    e.preventDefault();
    const text = `Chào anh Vũ, tôi là ${$("#l-name").value} (${$("#l-phone").value}). Cần tìm: ${$("#l-need").value || "đất La Gi"}`;
    const zalo = "https://zalo.me/" + CONTACT.zalo;
    const go = () => { if (!window.open(zalo, "_blank")) location.href = zalo; };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { alert("Đã chép nội dung. Dán vào khung chat Zalo nhé!"); go(); }, () => { alert("Bạn nhắn khu vực và tầm giá cần tìm trong khung chat Zalo nhé."); go(); });
    else { alert("Bạn nhắn khu vực và tầm giá cần tìm trong khung chat Zalo nhé."); go(); }
  };

  render();
  const lot = new URLSearchParams(location.search).get("lo");
  if (lot && LISTINGS.some((l) => l.id === lot)) openDetail(lot);
  else if (lot) {
    $("#count-text").textContent = "Lô " + lot + " không còn đăng. Xem các lô khác bên dưới hoặc gọi để hỏi.";
    $("#ban-do").scrollIntoView();
  }
})();

/* v3: chỉ hiện ảnh thật khi file ảnh có sẵn, thiếu ảnh thì giữ tranh vẽ / nền màu */
(function () {
  function probe(src, ok) { const i = new Image(); i.onload = ok; i.src = src; }
  const hero = document.getElementById("hero");
  // Điện thoại chỉ tải ảnh dọc, máy tính chỉ tải ảnh ngang (mốc 720px khớp với style.css)
  const heroImg = matchMedia("(max-width:720px)").matches ? "hero-mobile.jpg" : "hero.jpg";
  if (hero) probe("assets/img/" + heroImg, () => hero.classList.add("has-photo"));
  document.querySelectorAll(".why-card[data-img]").forEach((card) => {
    const src = card.dataset.img;
    probe(src, () => {
      card.querySelector(".why-img").style.backgroundImage = `url("${src}")`;
      card.classList.add("loaded");
      document.body.classList.add("why-photos");
    });
  });
})();
