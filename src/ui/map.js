let leafletPromise = null;
let activeMap = null;

async function loadLeaflet() {
  if (!leafletPromise) {
    leafletPromise = Promise.all([
      import('leaflet'),
      import('leaflet/dist/leaflet.css'),
    ]).then(([module]) => module);
  }
  return leafletPromise;
}

export function destroyMap() {
  if (activeMap) {
    activeMap.remove();
    activeMap = null;
  }
}

export async function mountMap(container, trip, { from, to }) {
  destroyMap();
  const L = await loadLeaflet();
  if (!container.isConnected) return;

  const map = L.map(container, { scrollWheelZoom: false });
  activeMap = map;

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  const fromPoint = [Number(from.lat), Number(from.lon)];
  const toPoint = [Number(to.lat), Number(to.lon)];
  const line = Array.isArray(trip.path) && trip.path.length > 1
    ? trip.path
    : [fromPoint, toPoint];

  L.polyline(line, {
    color: '#b34700',
    weight: 5,
    opacity: 0.85,
    lineJoin: 'round',
  }).addTo(map);

  const marker = (coords, color, name) =>
    L.circleMarker(coords, {
      radius: 7,
      color: '#ffffff',
      weight: 3,
      fillColor: color,
      fillOpacity: 1,
    })
      .addTo(map)
      .bindTooltip(name, { direction: 'top', offset: [0, -6] });

  marker(fromPoint, '#1f8a42', from.name);
  marker(toPoint, '#b34700', to.name);

  const bounds = L.latLngBounds(line);
  if (bounds.isValid()) {
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
  } else {
    map.setView([59.93, 30.31], 11);
  }

  requestAnimationFrame(() => {
    if (activeMap === map) map.invalidateSize();
  });
}
