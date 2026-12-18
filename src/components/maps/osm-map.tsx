"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { Circle, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { MAP_ATTRIBUTION, MAP_TILES, type MapPin, type MapPinKind } from "./map-types";

/**
 * The dashboard's map (restaurant pin, customers, drivers), behind one component so the provider can be swapped later.
 * Today: Leaflet + OpenStreetMap tiles, no API key. Load it with next/dynamic (ssr: false): see ./index.tsx.
 */
const COLORS: Record<MapPinKind, string> = { store: "#111827", home: "#e11d48", driver: "#2563eb" };
const icons = new Map<MapPinKind, L.DivIcon>();
function icon(kind: MapPinKind) {
  let i = icons.get(kind);
  if (i) return i;
  const c = COLORS[kind];
  i = kind === "driver"
    ? L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13], html: `<div style="width:26px;height:26px;border-radius:999px;background:${c};border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.25),0 4px 10px rgba(0,0,0,.3)"></div>` })
    : L.divIcon({ className: "", iconSize: [30, 40], iconAnchor: [15, 38], html: `<svg viewBox="0 0 24 31" width="30" height="40" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))"><path d="M12 30s10-9.3 10-17.5A10 10 0 0 0 2 12.5C2 20.7 12 30 12 30z" fill="${c}" stroke="#fff" stroke-width="1.6"/><circle cx="12" cy="12.5" r="3.4" fill="#fff"/></svg>` });
  icons.set(kind, i);
  return i;
}

function Fit({ pins, fitKey }: { pins: MapPin[]; fitKey?: string | number }) {
  const map = useMap();
  useEffect(() => {
    const pts = pins.map((p) => [p.lat, p.lng] as [number, number]);
    if (pts.length === 1) map.setView(pts[0]!, Math.max(map.getZoom(), 14));
    else if (pts.length > 1) map.fitBounds(pts, { padding: [32, 32], maxZoom: 16 });
    // only when the caller says the view should change (not on every driver move)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey, map]);
  return null;
}
function Pick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}
function Recenter({ center, zoom }: { center: { lat: number; lng: number }; zoom?: number }) {
  const map = useMap();
  useEffect(() => { map.setView([center.lat, center.lng], zoom ?? map.getZoom()); }, [center.lat, center.lng, zoom, map]);
  return null;
}

export type OsmMapProps = {
  center: { lat: number; lng: number }; zoom?: number; pins: MapPin[]; circleKm?: number | null;
  onPick?: (lat: number, lng: number) => void; fitKey?: string | number; follow?: boolean; className?: string;
};

export default function OsmMap({ center, zoom = 13, pins, circleKm, onPick, fitKey, follow, className }: OsmMapProps) {
  const store = pins.find((p) => p.kind === "store");
  const handlers = useMemo(() => new Map(pins.filter((p) => p.draggable).map((p) => [p.id, {
    dragend: (e: L.LeafletEvent) => { const ll = (e.target as L.Marker).getLatLng(); p.onMove?.(ll.lat, ll.lng); },
  }])), [pins]);
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={zoom} scrollWheelZoom={false} className={className ?? "size-full"} attributionControl>
      <TileLayer url={MAP_TILES} attribution={MAP_ATTRIBUTION} maxZoom={19} />
      {follow && <Recenter center={center} />}
      {fitKey !== undefined && <Fit pins={pins} fitKey={fitKey} />}
      {onPick && <Pick onPick={onPick} />}
      {store && circleKm ? <Circle center={[store.lat, store.lng]} radius={circleKm * 1000} pathOptions={{ color: "#16a34a", weight: 1.5, fillOpacity: 0.06 }} /> : null}
      {pins.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={icon(p.kind)} draggable={!!p.draggable} eventHandlers={handlers.get(p.id)} zIndexOffset={p.kind === "driver" ? 500 : 0}>
          {p.label && <Tooltip direction="top" offset={[0, p.kind === "driver" ? -12 : -36]}>{p.label}</Tooltip>}
        </Marker>
      ))}
    </MapContainer>
  );
}
