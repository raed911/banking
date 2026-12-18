"use client";
import dynamic from "next/dynamic";

/** The map, loaded only in the browser (Leaflet needs `window`). Swap the provider in ./osm-map.tsx. */
export const LiveMap = dynamic(() => import("./osm-map"), { ssr: false, loading: () => <div className="skeleton size-full" /> });
export type { MapPin, MapPinKind } from "./map-types";
