// VAYRO Menu · the map behind a small adapter (window.VMMap), so the provider can be swapped later without touching
// the checkout, the tracking page or the driver page. Today: Leaflet 1.9.4 (vendored) + OpenStreetMap tiles, no API key.
// OSM tile policy: visible attribution, normal browser requests only, no bulk download, no tile prefetching.
(function () {
  const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  const scriptDir = (() => {
    const el = document.querySelector('script[data-leaflet]');
    const data = document.getElementById('menu-data') || document.getElementById('track-data');
    try { return (el && el.dataset.leaflet) || JSON.parse(data.textContent).leaflet || '/menu-app/vendor/leaflet-1.9.4'; } catch { return '/menu-app/vendor/leaflet-1.9.4'; }
  })();
  let loading = null;
  function load() {
    if (window.L) return Promise.resolve(window.L);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = `${scriptDir}/leaflet.css`; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = `${scriptDir}/leaflet.js`; s.async = true;
      s.onload = () => resolve(window.L); s.onerror = () => { loading = null; reject(new Error('map')); };
      document.head.appendChild(s);
    });
    return loading;
  }

  // three kinds of pins: the restaurant, the customer's place, the driver (a moving dot)
  const ICONS = {
    store: { bg: '#111827', ring: '#ffffff', glyph: '<path d="M4 10h16l-1.5-5h-13zM5 10v9h14v-9M9 19v-5h6v5" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/>' },
    home: { bg: '#e11d48', ring: '#ffffff', glyph: '<circle cx="12" cy="10" r="3" fill="#fff"/>' },
    driver: { bg: '#2563eb', ring: '#ffffff', glyph: '<circle cx="12" cy="12" r="3.2" fill="#fff"/>' },
  };
  function icon(L, kind) {
    const k = ICONS[kind] || ICONS.home;
    if (kind === 'driver') {
      return L.divIcon({ className: 'vm-pin vm-driver', iconSize: [30, 30], iconAnchor: [15, 15],
        html: `<span class="vm-pulse"></span><svg viewBox="0 0 24 24" width="30" height="30"><circle cx="12" cy="12" r="10" fill="${k.bg}" stroke="${k.ring}" stroke-width="2.5"/>${k.glyph}</svg>` });
    }
    return L.divIcon({ className: 'vm-pin', iconSize: [34, 44], iconAnchor: [17, 42],
      html: `<svg viewBox="0 0 24 31" width="34" height="44"><path d="M12 30s10-9.3 10-17.5A10 10 0 0 0 2 12.5C2 20.7 12 30 12 30z" fill="${k.bg}" stroke="${k.ring}" stroke-width="1.6"/><g transform="translate(0 1)">${k.glyph}</g></svg>` });
  }

  /** A map in `el`. Returns small helpers; the rest of the app never touches Leaflet directly. */
  async function create(el, opts = {}) {
    const L = await load();
    const center = opts.center || { lat: 36.8065, lng: 10.1815 }; // Tunis
    const map = L.map(el, { zoomControl: true, attributionControl: true, scrollWheelZoom: !!opts.scrollZoom, tap: true })
      .setView([center.lat, center.lng], opts.zoom || 13);
    L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION, crossOrigin: false }).addTo(map);
    map.attributionControl.setPrefix(false);
    const markers = {};
    return {
      /** Puts (or moves) a pin; draggable pins call onMove(lat, lng) when dropped. */
      pin(id, at, o = {}) {
        if (!at) { if (markers[id]) { markers[id].remove(); delete markers[id]; } return; }
        if (markers[id]) { markers[id].setLatLng([at.lat, at.lng]); return; }
        const m = L.marker([at.lat, at.lng], { icon: icon(L, o.kind || id), draggable: !!o.draggable, keyboard: false, zIndexOffset: o.kind === 'driver' ? 500 : 0 }).addTo(map);
        if (o.onMove) m.on('dragend', () => { const p = m.getLatLng(); o.onMove(p.lat, p.lng); });
        if (o.title) m.bindTooltip(o.title);
        markers[id] = m;
      },
      onTap(fn) { map.on('click', (e) => fn(e.latlng.lat, e.latlng.lng)); },
      center(at, zoom) { map.setView([at.lat, at.lng], zoom || map.getZoom(), { animate: true }); },
      /** Shows every given point (ignores the missing ones). */
      fit(points, maxZoom = 16) {
        const pts = points.filter(Boolean).map((p) => [p.lat, p.lng]);
        if (pts.length === 1) map.setView(pts[0], Math.min(maxZoom, 15));
        else if (pts.length > 1) map.fitBounds(pts, { padding: [36, 36], maxZoom });
      },
      circle(at, km) { return L.circle([at.lat, at.lng], { radius: km * 1000, color: '#16a34a', weight: 1.5, fillOpacity: 0.06, interactive: false }).addTo(map); },
      resize() { map.invalidateSize(); },
      remove() { map.remove(); },
    };
  }

  /** Where the phone is (one reading). */
  function locate(timeout = 12000) {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('unavailable'));
      navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        (e) => reject(e), { enableHighAccuracy: true, timeout, maximumAge: 30000 });
    });
  }

  window.VMMap = { load, create, locate };
})();
