/** OpenStreetMap tiles (tile usage policy: visible attribution, normal browser use). Same values as public/menu-app/map.js. */
export const MAP_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const MAP_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export type MapPinKind = "store" | "home" | "driver";
export type MapPin = { id: string; kind: MapPinKind; lat: number; lng: number; label?: string; draggable?: boolean; onMove?: (lat: number, lng: number) => void };
