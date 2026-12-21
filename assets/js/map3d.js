/* Bản đồ 3D MapLibre GL JS (Esri + địa hình AWS) với dự phòng Leaflet 2D */
(function () {
  "use strict";

  const MAPLIBRE_JS = "https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.6.0/maplibre-gl.min.js";
  const MAPLIBRE_CSS = "https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/5.6.0/maplibre-gl.min.css";
  const LEAFLET_JS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
  const LEAFLET_CSS = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";

  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
  const TERRAIN_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";

  const DEFAULT_PITCH = 58;
  const TERRAIN_EXAGGERATION = 1.35;
  const DEFAULT_AREA_M2 = 300;
  const MIN_SIDE_M = 1;
  const MAX_SIDE_M = 2000;
  const LOAD_TIMEOUT_MS = 12000;
  const IMAGERY_TIMEOUT_MS = 8000;
  const CONTEXT_LOST_GRACE_MS = 3000;
  const BASE_PIN_OFFSET_Y = -10;

  const VALID_MODES = { mix: true, sat: true, map: true };

  // Bản dịch tiếng Việt cho toàn bộ thông báo/điều khiển của MapLibre
  const VI_LOCALE = {
    "AttributionControl.ToggleAttribution": "Ẩn hoặc hiện nguồn bản đồ",
    "AttributionControl.MapFeedback": "Góp ý bản đồ",
    "FullscreenControl.Enter": "Xem toàn màn hình",
    "FullscreenControl.Exit": "Thoát toàn màn hình",
    "GeolocateControl.FindMyLocation": "Vị trí của tôi",
    "GeolocateControl.LocationNotAvailable": "Không xác định được vị trí",
    "LogoControl.Title": "Logo MapLibre",
    "Map.Title": "Bản đồ 3D khu vực La Gi",
    "NavigationControl.ResetBearing": "Đưa hướng bắc lên trên",
    "NavigationControl.ZoomIn": "Phóng to",
    "NavigationControl.ZoomOut": "Thu nhỏ",
    "ScaleControl.Feet": "ft",
    "ScaleControl.Meters": "m",
    "ScaleControl.Kilometers": "km",
    "ScaleControl.Miles": "mi",
    "ScaleControl.NauticalMiles": "nm",
    "GlobeControl.Enable": "Bật chế độ địa cầu",
    "GlobeControl.Disable": "Tắt chế độ địa cầu",
    "TerrainControl.Enable": "Bật địa hình 3D",
    "TerrainControl.Disable": "Tắt địa hình 3D",
    "CooperativeGesturesHandler.WindowsHelpText": "Giữ Ctrl và cuộn để thu phóng bản đồ",
    "CooperativeGesturesHandler.MacHelpText": "Giữ ⌘ và cuộn để thu phóng bản đồ",
    "CooperativeGesturesHandler.MobileHelpText": "Dùng hai ngón tay để di chuyển bản đồ",
  };

  // ---------- Tải động CSS/JS có giới hạn thời gian ----------
  const assetCache = {};

  function loadStyle(href, timeoutMs) {
    if (document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) {
      return Promise.resolve();
    }
    if (assetCache[href]) return assetCache[href];

    const p = new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) {
          if (link.parentNode) link.parentNode.removeChild(link);
          delete assetCache[href];
          reject(err);
        } else {
          resolve();
        }
      };
      const timer = setTimeout(() => finish(new Error("Quá thời gian tải CSS")), timeoutMs);
      link.onload = () => finish(null);
      link.onerror = () => finish(new Error("Lỗi tải CSS"));
      document.head.appendChild(link);
    });
    assetCache[href] = p;
    return p;
  }

  function loadScript(src, timeoutMs, checkGlobal) {
    if (checkGlobal()) return Promise.resolve();
    if (assetCache[src]) return assetCache[src];

    const p = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      let done = false;
      const finish = (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (err) {
          if (script.parentNode) script.parentNode.removeChild(script);
          delete assetCache[src];
          reject(err);
        } else {
          resolve();
        }
      };
      const timer = setTimeout(() => finish(new Error("Quá thời gian tải JS")), timeoutMs);
      script.onload = () => {
        if (checkGlobal()) finish(null);
        else finish(new Error("Thư viện bản đồ không khởi tạo được"));
      };
      script.onerror = () => finish(new Error("Lỗi tải JS"));
      document.head.appendChild(script);
    });
    assetCache[src] = p;
    return p;
  }

  function loadMapLibre() {
    return Promise.all([
      loadStyle(MAPLIBRE_CSS, LOAD_TIMEOUT_MS),
      loadScript(MAPLIBRE_JS, LOAD_TIMEOUT_MS, () => !!(window.maplibregl && typeof window.maplibregl.Map === "function")),
    ]);
  }

  function loadLeaflet() {
    return Promise.all([
      loadStyle(LEAFLET_CSS, LOAD_TIMEOUT_MS),
      loadScript(LEAFLET_JS, LOAD_TIMEOUT_MS, () => !!(window.L && typeof window.L.map === "function")),
    ]);
  }

  // ---------- Kiểm tra thiết bị & hình học lô đất ----------
  function hasWebGL() {
    try {
      if (!window.WebGLRenderingContext) return false;
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl");
      c.width = 0;
      c.height = 0;
      return !!gl;
    } catch (_) {
      return false;
    }
  }

  function shouldUseTerrain() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData) return false;
    if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) return false;
    if (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2) return false;
    if (matchMedia("(max-width: 720px) and (pointer: coarse)").matches) return false;
    return true;
  }

  // Màn hình mật độ điểm ảnh cao: nạp ảnh vệ tinh sâu hơn 1 mức để nét hơn (bỏ qua khi bật tiết kiệm dữ liệu)
  function useHiDpiSat() {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData) return false;
    return (window.devicePixelRatio || 1) >= 1.5;
  }

  function parseEsriDate(raw) {
    const s = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
    if (!/^\d{8}$/.test(s)) return null;
    const year = Number(s.slice(0, 4));
    const month = Number(s.slice(4, 6));
    const day = Number(s.slice(6, 8));
    const maxYear = new Date().getFullYear() + 1;
    if (year < 2000 || year > maxYear || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
    return { year, month: String(month).padStart(2, "0") };
  }

  // Nâng ghim giá lên trên đỉnh khối 3D khi phóng gần; giữ nguyên ở mức tổng quan hoặc 2D phẳng
  function computePinOffsetY(zoom, pitchDeg, height, lat) {
    const sinP = Math.sin((Math.max(0, pitchDeg) * Math.PI) / 180);
    if (sinP < 0.05) return BASE_PIN_OFFSET_Y;
    const mpp = (78271.516964 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
    if (!(mpp > 0)) return BASE_PIN_OFFSET_Y;
    const lift = Math.round(((height + 4) / mpp) * sinP);
    if (lift < 4) return BASE_PIN_OFFSET_Y;
    return BASE_PIN_OFFSET_Y - Math.min(130, lift);
  }

  function validCoord(lat, lng) {
    if (lat == null || lng == null || lat === "" || lng === "") return false;
    const la = Number(lat);
    const lo = Number(lng);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
  }

  // Đọc polygon theo thứ tự [lat, lng] giống Google Maps, tự đóng vòng nếu chưa đóng
  function parsePolygon(poly) {
    if (!Array.isArray(poly) || poly.length < 3) return null;
    const pts = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      if (!Array.isArray(p) || p.length < 2 || !validCoord(p[0], p[1])) return null;
      const lng = Number(p[1]);
      const lat = Number(p[0]);
      const prev = pts[pts.length - 1];
      if (!prev || prev[0] !== lng || prev[1] !== lat) {
        pts.push([lng, lat]);
      }
    }
    if (pts.length > 1) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (first[0] === last[0] && first[1] === last[1]) pts.pop();
    }
    if (pts.length < 3) return null;

    // Loại đa giác suy biến (các điểm thẳng hàng)
    let area2 = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    if (Math.abs(area2) < 1e-13) return null;

    let sumLng = 0;
    let sumLat = 0;
    for (let i = 0; i < pts.length; i++) {
      sumLng += pts[i][0];
      sumLat += pts[i][1];
    }
    const center = [sumLng / pts.length, sumLat / pts.length];
    const ring = pts.concat([[pts[0][0], pts[0][1]]]);
    return { ring, center, fromPolygon: true };
  }

  // Chưa có polygon: tạo ô vuông quanh tâm đúng bằng diện tích (ô nhỏ thì đã có ghim giá để nhìn và chạm)
  function makeSquare(lat, lng, area) {
    const numArea = area != null && Number.isFinite(Number(area)) && Number(area) > 0 ? Number(area) : DEFAULT_AREA_M2;
    const side = Math.min(MAX_SIDE_M, Math.max(MIN_SIDE_M, Math.sqrt(numArea)));
    const half = side / 2;
    const dLat = half / 111320;
    const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
    const dLng = half / (111320 * cosLat);
    const ring = [
      [lng - dLng, lat - dLat],
      [lng + dLng, lat - dLat],
      [lng + dLng, lat + dLat],
      [lng - dLng, lat + dLat],
      [lng - dLng, lat - dLat],
    ];
    return { ring, center: [lng, lat], fromPolygon: false };
  }

  function getLotGeometry(lot) {
    if (!lot) return null;
    const poly = parsePolygon(lot.polygon);
    if (poly) return poly;
    if (validCoord(lot.lat, lot.lng)) {
      return makeSquare(Number(lot.lat), Number(lot.lng), lot.area);
    }
    return null;
  }

  function lotColors(status) {
    if (status === "Đã bán") return { color: "#595959", hoverColor: "#737373" };
    if (status === "Đã cọc") return { color: "#A85B00", hoverColor: "#C96E00" };
    return { color: "#B3121B", hoverColor: "#D61B25" };
  }

  function lotHeight(lot) {
    const a = lot && lot.area != null && Number.isFinite(Number(lot.area)) && Number(lot.area) > 0 ? Number(lot.area) : DEFAULT_AREA_M2;
    return Math.round(Math.min(22, Math.max(14, 11 + Math.log10(a + 10) * 3)));
  }

  function buildStyle(mode, reduceMotion, hiDpiSat) {
    const showSat = mode === "mix" || mode === "sat";
    const showRef = mode === "mix";
    const showStreet = mode === "map";
    const trans = { duration: reduceMotion ? 0 : 180 };

    return {
      version: 8,
      light: {
        anchor: "viewport",
        color: "#fff8ee",
        intensity: 0.45,
        position: [1.2, 210, 45],
      },
      sources: {
        sat: {
          type: "raster",
          tiles: [ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}"],
          tileSize: hiDpiSat ? 128 : 256,
          maxzoom: 18,
          attribution: "© Esri",
        },
        roads: {
          type: "raster",
          tiles: [ESRI + "Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
          maxzoom: 17,
          attribution: "© Esri",
        },
        names: {
          type: "raster",
          tiles: [ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
          maxzoom: 17,
          attribution: "© Esri",
        },
        street: {
          type: "raster",
          tiles: [ESRI + "World_Street_Map/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
          maxzoom: 17,
          attribution: "© Esri",
        },
        lots: {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        },
      },
      layers: [
        {
          id: "bg",
          type: "background",
          paint: { "background-color": "#141110" },
        },
        {
          id: "layer-sat",
          type: "raster",
          source: "sat",
          layout: { visibility: showSat ? "visible" : "none" },
          paint: {
            "raster-contrast": 0.08,
            "raster-saturation": 0.06,
          },
        },
        {
          id: "layer-roads",
          type: "raster",
          source: "roads",
          layout: { visibility: showRef ? "visible" : "none" },
        },
        {
          id: "layer-names",
          type: "raster",
          source: "names",
          layout: { visibility: showRef ? "visible" : "none" },
        },
        {
          id: "layer-street",
          type: "raster",
          source: "street",
          layout: { visibility: showStreet ? "visible" : "none" },
        },
        {
          id: "lots-outline",
          type: "line",
          source: "lots",
          paint: {
            "line-color": [
              "case",
              ["any", ["boolean", ["feature-state", "hover"], false], ["boolean", ["feature-state", "active"], false]],
              "#F3D9A4",
              "rgba(255, 255, 255, 0.82)",
            ],
            "line-width": [
              "case",
              ["any", ["boolean", ["feature-state", "hover"], false], ["boolean", ["feature-state", "active"], false]],
              3,
              1.6,
            ],
          },
        },
        {
          id: "lots-extrusion",
          type: "fill-extrusion",
          source: "lots",
          paint: {
            "fill-extrusion-color": [
              "case",
              ["any", ["boolean", ["feature-state", "hover"], false], ["boolean", ["feature-state", "active"], false]],
              ["to-color", ["get", "hoverColor"], "#D61B25"],
              ["to-color", ["get", "color"], "#B3121B"],
            ],
            "fill-extrusion-height": [
              "case",
              ["any", ["boolean", ["feature-state", "hover"], false], ["boolean", ["feature-state", "active"], false]],
              ["+", ["to-number", ["get", "height"], 18], 4],
              ["to-number", ["get", "height"], 18],
            ],
            "fill-extrusion-height-transition": trans,
            "fill-extrusion-color-transition": trans,
            "fill-extrusion-base": 0,
            "fill-extrusion-opacity": 0.88,
            "fill-extrusion-vertical-gradient": true,
          },
        },
      ],
    };
  }

  // ---------- Bộ điều khiển bản đồ chính ----------
  function createLagiMap(opts) {
    const sectionEl = opts.sectionEl;
    const mapEl = opts.mapEl;
    const modesEl = opts.modesEl;
    const captionEl = opts.captionEl;
    const imageryEl = opts.imageryEl;
    const contact = opts.contact;
    const center = opts.center;
    const fmtPrice = opts.fmtPrice;
    const fmtArea = opts.fmtArea;
    const statusClass = opts.statusClass;
    const esc = opts.esc;
    const reducedMotion = opts.reducedMotion;
    const onHighlight = opts.onHighlight;
    const onOpenDetail = opts.onOpenDetail;

    const force2D = new URLSearchParams(location.search).get("map") === "2d";

    let engine = "idle"; // idle | loading-3d | 3d | loading-2d | 2d | failed
    let glMap = null;
    let lfMap = null;
    let lfLayer = null;
    let lfModes = null;
    let lfAllLayers = null;
    let lfMarkers = {};

    let mapReady = false;
    let currentMode = "mix";
    let currentLots = [];
    let geoById = {};
    let featureIdByLotId = {};
    let markerWrapByLotId = {};
    let lotMarkers = [];
    let officeMarker = null;
    let officePopup = null;

    let hoveredFeatureId = null;
    let activeFeatureId = null;
    let activeLotId = null;

    let is3D = true;
    let btnToggle3D = null;
    let terrainAllowed = shouldUseTerrain();
    let terrainFailed = false;

    let hasFlownIn = false;
    let userInteracted = false;
    let cameraFittedToLots = false;
    let sectionInView = false;
    let pendingFocusId = null;
    let lastFitKey = "";
    let fitToken = 0;
    let isComputingFit = false;
    let imageryFetchStarted = false;
    let imageryText = "Ảnh vệ tinh: Esri";
    let contextLostTimer = null;
    let resizeRaf = 0;

    function updateModeButtons() {
      if (!modesEl) return;
      modesEl.querySelectorAll("button[data-mode]").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.mode === currentMode));
      });
    }

    function updateCaption(geoCount) {
      if (!captionEl) return;
      const loaded = (engine === "3d" && mapReady) || engine === "2d";
      const approx = currentLots.some((l) => {
        const g = getLotGeometry(l);
        return g && !g.fromPolygon;
      });
      captionEl.textContent =
        (engine === "3d" ? "Khối 3D chỉ để đánh dấu vị trí, không phải công trình có thật. " : "") +
        (approx ? "Vị trí gần đúng, không phải ranh đất chính xác." : "Ranh lô do người đăng vẽ, xem sổ để biết chính xác.");
      captionEl.hidden = !(loaded && geoCount > 0);
    }

    function updateImageryLine() {
      if (!imageryEl) return;
      const loaded = (engine === "3d" && mapReady) || engine === "2d";
      const show = loaded && currentMode !== "map";
      imageryEl.textContent = imageryText;
      imageryEl.hidden = !show;
    }

    // Lấy ngày chụp ảnh vệ tinh một lần từ Esri tại MAP_CENTER
    function fetchImageryDateOnce() {
      updateImageryLine();
      if (imageryFetchStarted || typeof fetch !== "function" || !center || !validCoord(center.lat, center.lng)) return;
      imageryFetchStarted = true;

      const lat = Number(center.lat);
      const lng = Number(center.lng);
      const minLng = (lng - 0.005).toFixed(6);
      const minLat = (lat - 0.005).toFixed(6);
      const maxLng = (lng + 0.005).toFixed(6);
      const maxLat = (lat + 0.005).toFixed(6);
      const url =
        ESRI +
        "World_Imagery/MapServer/identify?f=json" +
        `&geometry=${lng},${lat}&geometryType=esriGeometryPoint&sr=4326&tolerance=1` +
        `&mapExtent=${minLng},${minLat},${maxLng},${maxLat}` +
        "&imageDisplay=800,800,96&layers=all:0&returnGeometry=false";

      const ctrl = typeof AbortController === "function" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), IMAGERY_TIMEOUT_MS) : null;

      fetch(url, ctrl ? { signal: ctrl.signal } : undefined)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const raw =
            data &&
            Array.isArray(data.results) &&
            data.results[0] &&
            data.results[0].attributes &&
            data.results[0].attributes["DATE (YYYYMMDD)"];
          const parsed = parseEsriDate(raw);
          if (parsed) {
            imageryText = `Ảnh vệ tinh: Esri, chụp khoảng tháng ${parsed.month}/${parsed.year}`;
            updateImageryLine();
          }
        })
        .catch(() => {})
        .finally(() => {
          if (timer) clearTimeout(timer);
        });
    }

    function showLoading() {
      if (!mapEl) return;
      mapEl.innerHTML = '<p class="map-loading">Đang tải bản đồ…</p>';
    }

    function clearMapContainer() {
      if (!mapEl) return;
      mapEl.innerHTML = "";
      mapEl.className = "";
      mapEl.removeAttribute("style");
      try {
        delete mapEl._leaflet_id;
      } catch (_) {}
    }

    function showError() {
      engine = "failed";
      teardown3D();
      teardown2D();
      clearMapContainer();
      if (mapEl) {
        mapEl.innerHTML = '<p class="empty">Chưa tải được bản đồ. Kiểm tra mạng rồi mở lại trang.</p>';
      }
      if (modesEl) modesEl.hidden = true;
      if (captionEl) captionEl.hidden = true;
      if (imageryEl) imageryEl.hidden = true;
    }

    // ---------- Trạng thái khối 3D ----------
    function setBlockState(numId, state) {
      if (!glMap || !mapReady || numId == null) return;
      try {
        if (glMap.getSource("lots")) {
          glMap.setFeatureState({ source: "lots", id: numId }, state);
        }
      } catch (_) {}
    }

    function setHoverLot(lotId) {
      const nextId = lotId != null ? featureIdByLotId[lotId] : null;
      if (hoveredFeatureId === nextId) return;
      if (hoveredFeatureId != null) setBlockState(hoveredFeatureId, { hover: false });
      hoveredFeatureId = nextId != null ? nextId : null;
      if (hoveredFeatureId != null) setBlockState(hoveredFeatureId, { hover: true });
    }

    function setActiveLot(lotId) {
      if (activeLotId && markerWrapByLotId[activeLotId]) {
        markerWrapByLotId[activeLotId].classList.remove("is-active");
      }
      if (activeFeatureId != null) setBlockState(activeFeatureId, { active: false });
      activeLotId = lotId || null;
      activeFeatureId = lotId != null && featureIdByLotId[lotId] != null ? featureIdByLotId[lotId] : null;
      if (activeFeatureId != null) setBlockState(activeFeatureId, { active: true });
      if (activeLotId && markerWrapByLotId[activeLotId]) {
        markerWrapByLotId[activeLotId].classList.add("is-active");
      }
    }

    // ---------- Địa hình 3D ----------
    function enableTerrainIfAllowed() {
      if (!glMap || !mapReady || terrainFailed || !terrainAllowed || !is3D) return;
      try {
        if (!glMap.getSource("terrainDem")) {
          glMap.addSource("terrainDem", {
            type: "raster-dem",
            tiles: [TERRAIN_URL],
            encoding: "terrarium",
            tileSize: 256,
            maxzoom: 14,
            attribution: "Địa hình: AWS",
          });
        }
        if (!glMap.getTerrain()) {
          glMap.setTerrain({ source: "terrainDem", exaggeration: TERRAIN_EXAGGERATION });
        }
      } catch (_) {
        terrainFailed = true;
        disableTerrain(true);
      }
    }

    function disableTerrain(removeSource) {
      if (!glMap) return;
      try {
        if (glMap.getTerrain()) glMap.setTerrain(null);
      } catch (_) {}
      if (removeSource) {
        try {
          if (glMap.getSource("terrainDem")) glMap.removeSource("terrainDem");
        } catch (_) {}
      }
    }

    // ---------- Camera & nút điều khiển 3D ----------
    function syncToggleBtn() {
      if (!btnToggle3D) return;
      btnToggle3D.setAttribute("aria-pressed", String(is3D));
      btnToggle3D.title = is3D
        ? "Đang xem 3D nghiêng — nhấn để về 2D phẳng"
        : "Đang xem 2D phẳng — nhấn để bật 3D nghiêng";
    }

    function stepZoom(delta) {
      if (!glMap) return;
      const target = Math.max(glMap.getMinZoom(), Math.min(glMap.getMaxZoom(), glMap.getZoom() + delta));
      if (reducedMotion()) glMap.jumpTo({ zoom: target });
      else glMap.easeTo({ zoom: target, duration: 280 });
    }

    function rotateBy(delta) {
      if (!glMap) return;
      const target = glMap.getBearing() + delta;
      if (reducedMotion()) glMap.jumpTo({ bearing: target });
      else glMap.easeTo({ bearing: target, duration: 360 });
    }

    function toggle3DMode() {
      if (!glMap) return;
      is3D = !is3D;
      syncToggleBtn();
      if (is3D) {
        enableTerrainIfAllowed();
        if (reducedMotion()) glMap.jumpTo({ pitch: DEFAULT_PITCH });
        else glMap.easeTo({ pitch: DEFAULT_PITCH, duration: 480 });
      } else {
        disableTerrain(false);
        if (reducedMotion()) glMap.jumpTo({ pitch: 0, bearing: 0 });
        else glMap.easeTo({ pitch: 0, bearing: 0, duration: 480 });
      }
    }

    function createControls3D() {
      return {
        onAdd(map) {
          this._map = map;
          const wrap = document.createElement("div");
          wrap.className = "maplibregl-ctrl map3d-ctrls";
          wrap.setAttribute("role", "group");
          wrap.setAttribute("aria-label", "Điều khiển bản đồ 3D");

          const mkBtn = (cls, label, html, handler) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "map3d-btn" + (cls ? " " + cls : "");
            b.setAttribute("aria-label", label);
            b.title = label;
            b.innerHTML = html;
            b.addEventListener("click", (e) => {
              e.stopPropagation();
              userInteracted = true;
              fitToken++;
              handler();
            });
            return b;
          };

          const gZoom = document.createElement("div");
          gZoom.className = "map3d-group";
          gZoom.append(
            mkBtn(
              "",
              "Phóng to",
              '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
              () => stepZoom(1)
            ),
            mkBtn(
              "",
              "Thu nhỏ",
              '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
              () => stepZoom(-1)
            )
          );

          const gView = document.createElement("div");
          gView.className = "map3d-group";
          btnToggle3D = mkBtn("map3d-toggle", "Góc nhìn 3D nghiêng", "<span>3D</span>", toggle3DMode);
          syncToggleBtn();

          const btnRotL = mkBtn(
            "",
            "Xoay bản đồ sang trái",
            '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6.4 8.8A6.5 6.5 0 1 1 7.4 16.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M5.8 4.8l.6 4 4-.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            () => rotateBy(30)
          );
          const btnRotR = mkBtn(
            "",
            "Xoay bản đồ sang phải",
            '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M17.6 8.8A6.5 6.5 0 1 0 16.6 16.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><path d="M18.2 4.8l-.6 4-4-.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            () => rotateBy(-30)
          );

          gView.append(btnToggle3D, btnRotL, btnRotR);
          wrap.append(gZoom, gView);
          this._el = wrap;
          return wrap;
        },
        onRemove() {
          if (this._el && this._el.parentNode) this._el.parentNode.removeChild(this._el);
          this._map = null;
          btnToggle3D = null;
        },
      };
    }

    function getSafePinBox() {
      const w = mapEl ? mapEl.clientWidth || 360 : 360;
      const h = mapEl ? mapEl.clientHeight || 360 : 360;
      const margin = 10;
      let safeRight = w - margin;
      const ctrls = mapEl ? mapEl.querySelector(".map3d-ctrls") : null;
      if (ctrls && mapEl) {
        const mr = mapEl.getBoundingClientRect();
        const cr = ctrls.getBoundingClientRect();
        if (cr.width > 0 && cr.left > mr.left) {
          safeRight = Math.min(safeRight, Math.floor(cr.left - mr.left) - 8);
        }
      } else {
        safeRight = Math.min(safeRight, w - 62);
      }
      if (safeRight < margin + 120) safeRight = Math.max(margin + 120, w - 58);
      return {
        w,
        h,
        left: margin,
        right: safeRight,
        top: margin,
        bottom: Math.max(margin + 120, h - 34),
      };
    }

    function calcPadding() {
      const safe = getSafePinBox();
      const ctrlW = safe.w - safe.right;
      const halfPinW = 48;
      const maxLeft = Math.max(24, Math.floor(safe.w * 0.28));
      const maxRight = Math.max(48, Math.floor(safe.w * 0.42));
      const maxTop = Math.max(32, Math.floor(safe.h * 0.28));
      const maxBottom = Math.max(24, Math.floor(safe.h * 0.22));
      return {
        top: Math.min(72, maxTop),
        bottom: Math.min(54, maxBottom),
        left: Math.min(halfPinW + 12, maxLeft),
        right: Math.min(ctrlW + halfPinW + 8, maxRight),
      };
    }

    function updateMarkerOffsets() {
      if (!glMap || !lotMarkers.length) return;
      const z = glMap.getZoom();
      const p = glMap.getPitch();
      for (let i = 0; i < lotMarkers.length; i++) {
        const item = lotMarkers[i];
        const nextY = computePinOffsetY(z, p, item.height, item.lat);
        if (nextY !== item.lastOffsetY) {
          item.lastOffsetY = nextY;
          item.marker.setOffset([0, nextY]);
        }
      }
    }

    function measurePinsBounds() {
      const z = glMap.getZoom();
      const p = glMap.getPitch();
      let minL = Infinity;
      let maxR = -Infinity;
      let minT = Infinity;
      let maxB = -Infinity;
      for (let i = 0; i < lotMarkers.length; i++) {
        const item = lotMarkers[i];
        const pt = glMap.project(item.center);
        const btn = item.btn;
        const pw = ((btn && btn.offsetWidth) || 88) + 6;
        const ph = (btn && btn.offsetHeight) || 32;
        const hw = pw / 2;
        const lift = Math.abs(computePinOffsetY(z, p, item.height, item.lat));
        const l = pt.x - hw;
        const r = pt.x + hw;
        const t = pt.y - lift - ph;
        const b = Math.max(pt.y + 6, pt.y - lift + 6);
        if (l < minL) minL = l;
        if (r > maxR) maxR = r;
        if (t < minT) minT = t;
        if (b > maxB) maxB = b;
      }
      return { minL, maxR, minT, maxB };
    }

    // Kiểm tra lại vị trí chiếu thực tế của các ghim ở góc nghiêng 3D để không bị cắt mép hay lọt dưới cụm nút
    function refinePinsInSafeArea(instant) {
      if (!glMap || !mapReady || !lotMarkers.length) return;
      const safe = getSafePinBox();
      const safeW = safe.right - safe.left;
      const safeH = safe.bottom - safe.top;
      const safeCx = (safe.left + safe.right) / 2;
      const safeCy = (safe.top + safe.bottom) / 2;

      const startCam = instant
        ? null
        : {
            center: glMap.getCenter(),
            zoom: glMap.getZoom(),
            pitch: glMap.getPitch(),
            bearing: glMap.getBearing(),
          };

      let changed = false;
      const prevComputing = isComputingFit;
      isComputingFit = true;

      try {
        for (let iter = 0; iter < 6; iter++) {
          const box = measurePinsBounds();
          if (
            box.minL >= safe.left &&
            box.maxR <= safe.right &&
            box.minT >= safe.top &&
            box.maxB <= safe.bottom
          ) {
            break;
          }

          const curZ = glMap.getZoom();
          const curP = glMap.getPitch();
          const curB = glMap.getBearing();
          const spanW = Math.max(1, box.maxR - box.minL);
          const spanH = Math.max(1, box.maxB - box.minT);
          const pinsCx = (box.minL + box.maxR) / 2;
          const pinsCy = (box.minT + box.maxB) / 2;

          const moveX = safeCx - pinsCx;
          const moveY = safeCy - pinsCy;
          const targetScreenX = Math.max(safe.w * 0.1, Math.min(safe.w * 0.9, safe.w / 2 - moveX));
          const targetScreenY = Math.max(safe.h * 0.15, Math.min(safe.h * 0.85, safe.h / 2 - moveY));
          const nextCenter = glMap.unproject([targetScreenX, targetScreenY]);

          const ratio = Math.max(spanW / safeW, spanH / safeH);
          let nextZ = curZ;
          if (ratio > 0.98) {
            const dz = Math.max(0.25, Math.log2(ratio) + 0.18);
            nextZ = Math.max(glMap.getMinZoom(), curZ - dz);
          } else if (iter >= 2) {
            nextZ = Math.max(glMap.getMinZoom(), curZ - 0.3);
          }

          glMap.jumpTo({ center: nextCenter, zoom: nextZ, pitch: curP, bearing: curB });
          changed = true;
          if (nextZ <= glMap.getMinZoom() && ratio > 1) break;
        }

        if (changed && !instant && !reducedMotion() && startCam) {
          const finalCam = {
            center: glMap.getCenter(),
            zoom: glMap.getZoom(),
            pitch: glMap.getPitch(),
            bearing: glMap.getBearing(),
          };
          glMap.jumpTo(startCam);
          isComputingFit = prevComputing;
          glMap.easeTo(Object.assign({}, finalCam, { duration: 280 }));
          return;
        }
      } finally {
        isComputingFit = prevComputing;
      }
      updateMarkerOffsets();
    }

    function maybeFlyIn() {
      if (engine !== "3d" || !glMap || !mapReady) return;
      if (!sectionInView || hasFlownIn || userInteracted || cameraFittedToLots) return;
      hasFlownIn = true;
      is3D = true;
      syncToggleBtn();
      enableTerrainIfAllowed();
      const target = {
        center: [center.lng, center.lat],
        zoom: center.zoom,
        pitch: DEFAULT_PITCH,
        bearing: 0,
      };
      if (reducedMotion()) {
        glMap.jumpTo(target);
      } else {
        glMap.flyTo(Object.assign({}, target, { duration: 1500, curve: 1.25 }));
      }
    }

    function applyMode3D(mode) {
      if (!glMap || !mapReady) return;
      const showSat = mode === "mix" || mode === "sat";
      const showRef = mode === "mix";
      const showStreet = mode === "map";
      const setVis = (id, vis) => {
        if (glMap.getLayer(id)) glMap.setLayoutProperty(id, "visibility", vis ? "visible" : "none");
      };
      setVis("layer-sat", showSat);
      setVis("layer-roads", showRef);
      setVis("layer-names", showRef);
      setVis("layer-street", showStreet);
    }

    function clearLotMarkers3D() {
      for (let i = 0; i < lotMarkers.length; i++) {
        lotMarkers[i].marker.remove();
      }
      lotMarkers = [];
      markerWrapByLotId = {};
    }

    function renderOffice3D() {
      if (officePopup) {
        officePopup.remove();
        officePopup = null;
      }
      if (officeMarker) {
        officeMarker.remove();
        officeMarker = null;
      }
      if (!glMap || !contact || !contact.office || !validCoord(contact.office.lat, contact.office.lng)) return;

      const lngLat = [Number(contact.office.lng), Number(contact.office.lat)];
      const wrap = document.createElement("div");
      wrap.className = "map3d-marker-wrap";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pin office map3d-pin";
      btn.textContent = "Văn phòng";
      btn.setAttribute("aria-label", `Văn phòng ${contact.name || "Nhà Đất La Gi"}`);
      btn.setAttribute("aria-expanded", "false");
      wrap.appendChild(btn);

      // Tự quản lý Popup thay vì marker.setPopup để click, Enter và Space chỉ bật/tắt đúng 1 lần
      const popup = new window.maplibregl.Popup({ offset: 38, closeButton: true, closeOnClick: true })
        .setLngLat(lngLat)
        .setHTML(`<b>${esc(contact.name)}</b><br>${esc(contact.address)}`);

      popup.on("open", () => btn.setAttribute("aria-expanded", "true"));
      popup.on("close", () => btn.setAttribute("aria-expanded", "false"));

      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        userInteracted = true;
        if (popup.isOpen()) popup.remove();
        else popup.addTo(glMap);
      });

      officePopup = popup;
      officeMarker = new window.maplibregl.Marker({ element: wrap, anchor: "bottom", offset: [0, BASE_PIN_OFFSET_Y] })
        .setLngLat(lngLat)
        .addTo(glMap);
    }

    function fitLots3D(geoList, instant) {
      if (!glMap || !mapReady || !geoList.length) return;
      cameraFittedToLots = true;
      const targetPitch = is3D ? DEFAULT_PITCH : 0;
      const bounds = new window.maplibregl.LngLatBounds();
      for (let i = 0; i < geoList.length; i++) {
        const ring = geoList[i].geom.ring;
        for (let j = 0; j < ring.length; j++) bounds.extend(ring[j]);
      }
      const noAnim = instant || reducedMotion();
      const token = ++fitToken;
      glMap.fitBounds(bounds, {
        padding: calcPadding(),
        maxZoom: 16,
        pitch: targetPitch,
        duration: noAnim ? 0 : 750,
      });
      if (noAnim) {
        refinePinsInSafeArea(true);
      } else {
        glMap.once("moveend", () => {
          if (token !== fitToken || engine !== "3d" || !mapReady) return;
          refinePinsInSafeArea(false);
        });
      }
    }

    function renderLots3D(isInitial) {
      if (!glMap || !mapReady) return;
      setHoverLot(null);
      if (activeFeatureId != null) {
        setBlockState(activeFeatureId, { active: false });
        activeFeatureId = null;
      }
      try {
        if (glMap.getSource("lots")) glMap.removeFeatureState({ source: "lots" });
      } catch (_) {}
      clearLotMarkers3D();
      geoById = {};
      featureIdByLotId = {};

      const features = [];
      const geoList = [];

      for (let i = 0; i < currentLots.length; i++) {
        const lot = currentLots[i];
        const geom = getLotGeometry(lot);
        if (!geom) continue;

        const numId = i + 1;
        const colors = lotColors(lot.status);
        const height = lotHeight(lot);
        geoById[lot.id] = { lot, geom, numId };
        featureIdByLotId[lot.id] = numId;
        geoList.push({ lot, geom, numId });

        features.push({
          type: "Feature",
          id: numId,
          properties: {
            lotId: lot.id,
            color: colors.color,
            hoverColor: colors.hoverColor,
            height,
          },
          geometry: {
            type: "Polygon",
            coordinates: [geom.ring],
          },
        });

        // Ghim nhãn giá nổi trên khối 3D để dễ đọc và dễ bấm ở góc nhìn tổng quan
        const wrap = document.createElement("div");
        wrap.className = "map3d-marker-wrap";
        const btn = document.createElement("button");
        btn.type = "button";
        const sc = statusClass(lot.status);
        btn.className = "pin map3d-pin" + (sc ? " " + sc : "");
        btn.textContent = fmtPrice(lot.price);
        btn.setAttribute("aria-label", `${lot.title || lot.id}, ${fmtPrice(lot.price)} — xem chi tiết`);

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          userInteracted = true;
          setActiveLot(lot.id);
          onHighlight(lot.id);
          onOpenDetail(lot.id);
        });
        btn.addEventListener("mouseenter", () => setHoverLot(lot.id));
        btn.addEventListener("mouseleave", () => setHoverLot(null));
        btn.addEventListener("focus", () => setHoverLot(lot.id));
        btn.addEventListener("blur", () => setHoverLot(null));

        wrap.appendChild(btn);
        const lat = geom.center[1];
        const initOffsetY = computePinOffsetY(glMap.getZoom(), glMap.getPitch(), height, lat);
        const marker = new window.maplibregl.Marker({ element: wrap, anchor: "bottom", offset: [0, initOffsetY] })
          .setLngLat(geom.center)
          .addTo(glMap);
        lotMarkers.push({ marker, btn, wrap, center: geom.center, height, lat, lastOffsetY: initOffsetY });
        markerWrapByLotId[lot.id] = wrap;
      }

      const src = glMap.getSource("lots");
      if (src) {
        src.setData({ type: "FeatureCollection", features });
      }

      if (activeLotId && geoById[activeLotId]) {
        setActiveLot(activeLotId);
      } else {
        activeLotId = null;
      }

      updateCaption(geoList.length);

      const nextKey = geoList.map((g) => g.lot.id).join("|");
      if (geoList.length > 0 && (isInitial || nextKey !== lastFitKey)) {
        lastFitKey = nextKey;
        fitLots3D(geoList, isInitial);
      } else if (geoList.length === 0) {
        lastFitKey = "";
      }
    }

    function focusLot3D(id) {
      const entry = geoById[id];
      if (!entry || !glMap || !mapReady) return false;
      userInteracted = true;
      cameraFittedToLots = true;
      fitToken++;
      setActiveLot(id);
      const target = {
        center: entry.geom.center,
        zoom: 17,
        pitch: is3D ? DEFAULT_PITCH : 0,
      };
      if (reducedMotion()) {
        glMap.jumpTo(target);
        updateMarkerOffsets();
      } else {
        glMap.flyTo(Object.assign({}, target, { duration: 950 }));
      }
      return true;
    }

    function teardown3D() {
      if (contextLostTimer) {
        clearTimeout(contextLostTimer);
        contextLostTimer = null;
      }
      fitToken++;
      clearLotMarkers3D();
      if (officePopup) {
        officePopup.remove();
        officePopup = null;
      }
      if (officeMarker) {
        officeMarker.remove();
        officeMarker = null;
      }
      if (glMap) {
        try {
          glMap.remove();
        } catch (_) {}
        glMap = null;
      }
      mapReady = false;
      btnToggle3D = null;
      hoveredFeatureId = null;
      activeFeatureId = null;
      if (captionEl) captionEl.hidden = true;
    }

    function mountMapLibre() {
      clearMapContainer();
      const hasInitialGeoLots = currentLots.some((l) => !!getLotGeometry(l));
      const dpr = window.devicePixelRatio || 1;
      const pixelRatio = Math.min(dpr, 2);
      const hiDpiSat = useHiDpiSat();

      // Chưa có lô: bắt đầu xa và phẳng rồi bay nghiêng vào La Gi khi cuộn tới
      const startZoom = hasInitialGeoLots || reducedMotion() ? center.zoom : Math.max(10, center.zoom - 2);
      const startPitch = hasInitialGeoLots || reducedMotion() ? DEFAULT_PITCH : 0;

      const map = new window.maplibregl.Map({
        container: mapEl,
        style: buildStyle(currentMode, reducedMotion(), hiDpiSat),
        center: [center.lng, center.lat],
        zoom: startZoom,
        pitch: startPitch,
        bearing: 0,
        minZoom: 9,
        maxZoom: 19,
        maxPitch: 65,
        cooperativeGestures: true,
        locale: VI_LOCALE,
        pixelRatio,
        fadeDuration: reducedMotion() ? 0 : 150,
      });

      glMap = map;
      engine = "3d";
      is3D = true;

      map.addControl(createControls3D(), "top-right");

      map.on("error", (e) => {
        const msg = e && e.error ? String(e.error.message || e.error) : "";
        if ((e && e.sourceId === "terrainDem") || /terrarium|elevation-tiles-prod/i.test(msg)) {
          terrainFailed = true;
          disableTerrain(true);
        }
      });

      map.on("webglcontextlost", () => {
        if (contextLostTimer) clearTimeout(contextLostTimer);
        contextLostTimer = setTimeout(() => {
          contextLostTimer = null;
          if (engine === "3d") activateLeafletFallback();
        }, CONTEXT_LOST_GRACE_MS);
      });

      map.on("webglcontextrestored", () => {
        if (contextLostTimer) {
          clearTimeout(contextLostTimer);
          contextLostTimer = null;
        }
      });

      map.on("movestart", (e) => {
        if (e && e.originalEvent) {
          userInteracted = true;
          fitToken++;
        }
      });

      map.on("move", () => {
        if (!isComputingFit) updateMarkerOffsets();
      });

      map.on("pitchend", () => {
        if (!glMap || engine !== "3d") return;
        if (!hasFlownIn && !userInteracted && !cameraFittedToLots) return;
        const tilted = glMap.getPitch() >= 8;
        if (tilted !== is3D) {
          is3D = tilted;
          syncToggleBtn();
          if (is3D) enableTerrainIfAllowed();
          else disableTerrain(false);
        }
      });

      map.on("mousemove", "lots-extrusion", (e) => {
        if (!glMap || engine !== "3d" || !mapReady) return;
        const f = e.features && e.features[0];
        if (!f || !f.properties) return;
        glMap.getCanvas().style.cursor = "pointer";
        setHoverLot(f.properties.lotId);
      });

      map.on("mouseleave", "lots-extrusion", () => {
        if (!glMap || engine !== "3d") return;
        glMap.getCanvas().style.cursor = "";
        setHoverLot(null);
      });

      map.on("click", "lots-extrusion", (e) => {
        if (!glMap || engine !== "3d" || !mapReady) return;
        const f = e.features && e.features[0];
        if (!f || !f.properties || !f.properties.lotId) return;
        const id = f.properties.lotId;
        userInteracted = true;
        setActiveLot(id);
        onHighlight(id);
        onOpenDetail(id);
      });

      const onStyleReady = () => {
        if (mapReady || glMap !== map) return;
        mapReady = true;

        try {
          if (typeof map.setSky === "function") {
            map.setSky({
              "sky-color": "#7ba3c7",
              "sky-horizon-blend": 0.4,
              "horizon-color": "#d6d0c6",
              "horizon-fog-blend": 0.5,
              "fog-color": "#cfc8be",
              "fog-ground-blend": 0.85,
            });
          }
        } catch (_) {}

        applyMode3D(currentMode);
        enableTerrainIfAllowed();
        renderOffice3D();
        renderLots3D(true);
        fetchImageryDateOnce();

        if (pendingFocusId) {
          const targetId = pendingFocusId;
          pendingFocusId = null;
          focusLot3D(targetId);
        } else {
          maybeFlyIn();
        }
      };

      if (map.isStyleLoaded()) onStyleReady();
      else map.once("style.load", onStyleReady);
    }

    // ---------- Dự phòng Leaflet 2D ----------
    function teardown2D() {
      if (lfMap) {
        try {
          lfMap.remove();
        } catch (_) {}
        lfMap = null;
      }
      lfLayer = null;
      lfModes = null;
      lfAllLayers = null;
      lfMarkers = {};
    }

    function applyMode2D(mode) {
      if (!lfMap || !lfModes || !lfAllLayers) return;
      lfAllLayers.forEach((l) => lfMap.removeLayer(l));
      (lfModes[mode] || lfModes.mix).forEach((l) => l.addTo(lfMap));
    }

    function renderLots2D() {
      if (!lfMap || !lfLayer) return;
      lfLayer.clearLayers();
      lfMarkers = {};
      const pts = [];
      const anim = !reducedMotion();

      currentLots.forEach((x) => {
        const geom = getLotGeometry(x);
        if (!geom) return;
        const lat = validCoord(x.lat, x.lng) ? Number(x.lat) : geom.center[1];
        const lng = validCoord(x.lat, x.lng) ? Number(x.lng) : geom.center[0];
        if (geom.fromPolygon) {
          window.L.polygon(geom.ring.map((p) => [p[1], p[0]]), {
            color: "#fff",
            weight: 2,
            fillColor: lotColors(x.status).color,
            fillOpacity: 0.45,
            interactive: false,
          }).addTo(lfLayer);
        }
        const m = window.L.marker([lat, lng], {
          icon: window.L.divIcon({
            className: "",
            html: `<span class="pin ${statusClass(x.status)}">${esc(fmtPrice(x.price))}</span>`,
          }),
        }).addTo(lfLayer);
        m.bindPopup(
          `<b>${esc(x.title)}</b><br>${esc(fmtArea(x.area))}, ${esc(fmtPrice(x.price))}<br><a href="#" data-open="${esc(x.id)}">Xem chi tiết</a>`
        );
        m.on("click", () => onHighlight(x.id));
        lfMarkers[x.id] = m;
        pts.push([lat, lng]);
      });

      if (pts.length > 1) lfMap.fitBounds(pts, { padding: [40, 40], maxZoom: 16, animate: anim });
      else if (pts.length === 1) lfMap.setView(pts[0], 16, { animate: anim });
      updateCaption(pts.length);
    }

    function focusLot2D(id) {
      const m = lfMarkers[id];
      if (!m || !lfMap) return false;
      lfMap.setView(m.getLatLng(), 17, { animate: !reducedMotion() });
      m.openPopup();
      return true;
    }

    function mountLeaflet() {
      clearMapContainer();
      const L = window.L;
      // Trên màn cảm ứng tắt kéo 1 ngón để không cản cuộn trang (vẫn giữ chụm phóng và nút +/-)
      const isTouchMobile = matchMedia("(pointer: coarse)").matches || !!(L.Browser && L.Browser.mobile);
      const map = L.map(mapEl, {
        scrollWheelZoom: false,
        dragging: !isTouchMobile,
        touchZoom: true,
      }).setView([center.lat, center.lng], center.zoom);
      const tile = (name, opt) =>
        L.tileLayer(
          ESRI + name + "/MapServer/tile/{z}/{y}/{x}",
          Object.assign({ maxZoom: 19, maxNativeZoom: 17, attribution: "© Esri" }, opt)
        );
      // Với tileSize 128 + zoomOffset 1, Leaflet áp maxNativeZoom trước khi cộng zoomOffset (17 + 1 = z18)
      const hiDpiSat = useHiDpiSat();
      const sat = tile(
        "World_Imagery",
        hiDpiSat ? { tileSize: 128, zoomOffset: 1, maxNativeZoom: 17 } : { maxNativeZoom: 18 }
      );
      const roads = tile("Reference/World_Transportation", { zIndex: 5 });
      const names = tile("Reference/World_Boundaries_and_Places", { zIndex: 6 });
      const street = tile("World_Street_Map");

      lfMap = map;
      lfAllLayers = [sat, roads, names, street];
      lfModes = { mix: [sat, roads, names], sat: [sat], map: [street] };
      engine = "2d";

      if (modesEl) modesEl.hidden = false;
      if (captionEl) captionEl.hidden = true;
      updateModeButtons();
      applyMode2D(currentMode);
      fetchImageryDateOnce();

      map.on("click", () => map.scrollWheelZoom.enable());

      if (contact && contact.office && validCoord(contact.office.lat, contact.office.lng)) {
        L.marker([Number(contact.office.lat), Number(contact.office.lng)], {
          icon: L.divIcon({ className: "", html: '<span class="pin office">Văn phòng</span>' }),
        })
          .addTo(map)
          .bindPopup(`<b>${esc(contact.name)}</b><br>${esc(contact.address)}`);
      }

      lfLayer = L.layerGroup().addTo(map);
      renderLots2D();

      if (pendingFocusId) {
        const targetId = pendingFocusId;
        pendingFocusId = null;
        focusLot2D(targetId);
      }
    }

    function activateLeafletFallback() {
      if (engine === "loading-2d" || engine === "2d" || engine === "failed") return;
      teardown3D();
      teardown2D();
      engine = "loading-2d";
      showLoading();

      loadLeaflet()
        .then(() => {
          if (engine !== "loading-2d") return;
          try {
            mountLeaflet();
          } catch (_) {
            showError();
          }
        })
        .catch(() => {
          showError();
        });
    }

    // ---------- Tải lười khi sắp cuộn tới #ban-do ----------
    function ensureLoaded() {
      if (engine !== "idle") return;
      if (force2D || !hasWebGL()) {
        activateLeafletFallback();
        return;
      }

      engine = "loading-3d";
      showLoading();

      loadMapLibre()
        .then(() => {
          if (engine !== "loading-3d") return;
          try {
            mountMapLibre();
          } catch (_) {
            activateLeafletFallback();
          }
        })
        .catch(() => {
          activateLeafletFallback();
        });
    }

    if ("IntersectionObserver" in window && sectionEl) {
      // Bắt đầu tải thư viện trước khi khung bản đồ vào màn hình khoảng 450px
      const loadIO = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            loadIO.disconnect();
            ensureLoaded();
          }
        },
        { rootMargin: "450px 0px 450px 0px" }
      );
      loadIO.observe(sectionEl);

      // Bay nghiêng vào La Gi một lần khi khung bản đồ thực sự hiện trong màn hình
      const viewIO = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((e) => e.isIntersecting);
          sectionInView = visible;
          if (visible) {
            ensureLoaded();
            maybeFlyIn();
          }
        },
        { threshold: 0.35 }
      );
      viewIO.observe(mapEl || sectionEl);
    } else {
      sectionInView = true;
      ensureLoaded();
    }

    function resize() {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        if (engine === "3d" && glMap) glMap.resize();
        else if (engine === "2d" && lfMap) lfMap.invalidateSize();
      });
    }

    if ("ResizeObserver" in window && mapEl) {
      const ro = new ResizeObserver(() => resize());
      ro.observe(mapEl);
    }

    // ---------- Giao diện công khai cho main.js ----------
    return {
      setLots(list) {
        currentLots = Array.isArray(list) ? list.slice() : [];
        if (engine === "3d" && mapReady) renderLots3D(false);
        else if (engine === "2d" && lfMap) renderLots2D();
      },
      setMode(mode) {
        if (!VALID_MODES[mode]) return;
        currentMode = mode;
        updateModeButtons();
        updateImageryLine();
        ensureLoaded();
        if (engine === "3d" && mapReady) applyMode3D(mode);
        else if (engine === "2d" && lfMap) applyMode2D(mode);
      },
      focusLot(id) {
        const lot = currentLots.find((x) => x.id === id);
        if (!lot || !getLotGeometry(lot) || engine === "failed") return false;
        if (engine === "3d" && mapReady) return focusLot3D(id);
        if (engine === "2d" && lfMap) return focusLot2D(id);
        pendingFocusId = id;
        ensureLoaded();
        return true;
      },
      resize,
      ensureLoaded,
    };
  }

  window.createLagiMap = createLagiMap;
})();
