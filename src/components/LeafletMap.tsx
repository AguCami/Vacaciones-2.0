import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Point } from "../lib/geo";
import { t } from "../lib/i18n";

/** `away`: queda fuera del encuadre inicial, como el aeropuerto de otra ciudad. */
export interface Pin extends Point { id: string; label: string; title: string; away?: boolean }
export interface Line { points: [number, number][]; dashed?: boolean; flight?: boolean }

const TILES = import.meta.env.VITE_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  import.meta.env.VITE_TILE_ATTRIBUTION || '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

const PLANE = "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z";
/** Un arco suave entre dos puntos, para que un vuelo no parezca una ruta. */
function curve([y1, x1]: [number, number], [y2, x2]: [number, number]): [number, number][] {
  const [cy, cx] = [(y1 + y2) / 2 + Math.abs(x2 - x1) * 0.18, (x1 + x2) / 2 + (x1 === x2 ? Math.abs(y2 - y1) * 0.18 : 0)];
  return Array.from({ length: 33 }, (_, i) => {
    const k = i / 32;
    return [(1 - k) ** 2 * y1 + 2 * k * (1 - k) * cy + k * k * y2, (1 - k) ** 2 * x1 + 2 * k * (1 - k) * cx + k * k * x2];
  });
}

const WORLD = { lat: 10, lon: -30, zoom: 2 };

/** Crea el mapa una sola vez y lo destruye al salir. */
export function useLeaflet(start: Point | null, zoom: number, onReady?: (map: L.Map) => (() => void) | void) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map>(null);
  useEffect(() => {
    const m = L.map(box.current!, {
      center: start ? [start.lat, start.lon] : [WORLD.lat, WORLD.lon],
      zoom: start ? zoom : WORLD.zoom,
      zoomControl: false,
    });
    m.attributionControl.setPrefix(false);
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
    // Los botones solo ayudan donde no hay pellizco.
    if (matchMedia("(pointer: fine)").matches) L.control.zoom({ position: "topright", zoomInTitle: t("Acercar"), zoomOutTitle: t("Alejar") }).addTo(m);
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(box.current!);
    const cleanup = onReady?.(m);
    return () => {
      cleanup?.();
      resize.disconnect();
      // Leaflet 1.9 falla si se lo destruye en medio de un zoom animado: esto cancela el final pendiente.
      Object.assign(m, { _animatingZoom: false });
      m.remove();
      map.current = null;
    };
    // El punto inicial solo importa al crear el mapa.
  }, []);
  return { box, map };
}

/** El auto del viaje. `follow` lo mantiene a la vista mientras avanza. */
export interface Car extends Point { west: boolean; follow: boolean }

export default function LeafletMap({ pins, lines, selected, onSelect, me, center, credit, car, carImage, carName }: {
  pins: Pin[]; lines: Line[]; selected: string | null; onSelect: (id: string) => void; me: Point | null; center: Point | null; credit?: string; car?: Car | null; carImage?: string; carName?: string;
}) {
  const { box, map } = useLeaflet(center, 12);
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; });

  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current!);
    for (const p of pins) {
      const active = p.id === selected;
      L.marker([p.lat, p.lon], {
        icon: L.divIcon({ className: `pin${active ? " pin-on" : ""}`, html: `<span>${p.label}</span>`, iconSize: [36, 36], iconAnchor: [18, 18] }),
        title: p.title, alt: t("Parada {0}: {1}", p.label, p.title), zIndexOffset: active ? 1000 : 0,
      }).on("click", () => select.current(p.id)).addTo(layer);
    }
    return () => { layer.remove(); };
  }, [pins, selected, map]);

  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current!);
    for (const { points, dashed, flight } of lines) {
      if (flight) {
        const arc = curve(points[0], points[points.length - 1]);
        L.polyline(arc, { className: "route-flight", weight: 3, dashArray: "2 8", interactive: false }).addTo(layer);
        const [a, b] = [points[0], points[points.length - 1]].map((p) => map.current!.project(p, 5));
        // El dibujo apunta en diagonal, arriba a la derecha.
        const turn = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 45;
        L.marker(arc[arc.length >> 1], {
          icon: L.divIcon({ className: "plane", html: `<svg viewBox="0 0 24 24" style="transform:rotate(${turn}deg)"><path d="${PLANE}"/></svg>`, iconSize: [24, 24], iconAnchor: [12, 12] }), interactive: false, keyboard: false, zIndexOffset: -1000,
        }).addTo(layer);
      } else if (dashed) {
        L.polyline(points, { className: "route-dashed", weight: 3, dashArray: "2 8", interactive: false }).addTo(layer);
      } else {
        // Borde y centro, para que se distinga sobre cualquier calle.
        L.polyline(points, { className: "route-edge", weight: 9, interactive: false }).addTo(layer);
        L.polyline(points, { className: "route-line", weight: 5, interactive: false }).addTo(layer);
      }
    }
    return () => { layer.remove(); };
  }, [lines, map]);

  // Encuadra cuando cambia el conjunto de paradas, no con cada toque.
  const shape = pins.map((p) => `${p.lat},${p.lon}`).join("|");
  useEffect(() => {
    // A la derecha se deja lugar para los botones.
    const near = pins.filter((p) => !p.away);
    if (near.length === 1) map.current!.setView([near[0].lat, near[0].lon], 15);
    else if (near.length) map.current!.fitBounds(L.latLngBounds(near.map((p) => [p.lat, p.lon])), { paddingTopLeft: [36, 36], paddingBottomRight: [80, 36], maxZoom: 16 });
  }, [shape]);

  useEffect(() => {
    const p = pins.find((x) => x.id === selected);
    if (p) map.current!.panTo([p.lat, p.lon]);
  }, [selected]);

  useEffect(() => {
    if (!me) return;
    const dot = L.marker([me.lat, me.lon], {
      icon: L.divIcon({ className: "me-dot", iconSize: [20, 20] }), title: t("Estás acá"), alt: t("Tu ubicación"), interactive: false, zIndexOffset: 500,
    }).addTo(map.current!);
    map.current!.setView([me.lat, me.lon], Math.max(map.current!.getZoom(), 14));
    return () => { dot.remove(); };
  }, [me, map]);

  const carPin = useRef<L.Marker>(null);
  const shown = !!car;
  useEffect(() => {
    if (!shown) return;
    // Como elemento y no como texto: así nada del viaje se interpreta como HTML.
    const image = Object.assign(new Image(68, 31), { src: carImage ?? "", alt: "" });
    const m = L.marker([0, 0], {
      icon: L.divIcon({ className: "car", html: image, iconSize: [68, 31], iconAnchor: [34, 30] }),
      title: carName, alt: carName, interactive: false, keyboard: false, zIndexOffset: 2000,
    });
    carPin.current = m;
    return () => { m.remove(); carPin.current = null; };
  }, [shown, carImage, carName]);
  useEffect(() => {
    if (!car || !carPin.current) return;
    const m = map.current!;
    carPin.current.setLatLng([car.lat, car.lon]);
    if (!m.hasLayer(carPin.current)) carPin.current.addTo(m);
    carPin.current.getElement()!.classList.toggle("car-west", car.west);
    if (!car.follow) return;
    if (m.getZoom() < 11) m.setView([car.lat, car.lon], 13);
    else if (!m.getBounds().pad(-0.25).contains([car.lat, car.lon])) m.panTo([car.lat, car.lon]);
  }, [car, map, carImage, carName]);

  useEffect(() => {
    if (!credit) return;
    const control = map.current!.attributionControl;
    control.addAttribution(credit);
    return () => { control.removeAttribution(credit); };
  }, [credit, map]);

  return <div ref={box} className="map" />;
}
