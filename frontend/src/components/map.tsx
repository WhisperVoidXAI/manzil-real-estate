"use client";

import dynamic from "next/dynamic";

/** Leaflet touches `window`, so the map only renders in the browser. */
export const Map = dynamic(() => import("./map-view"), {
  ssr: false,
  loading: () => <div className="skeleton h-full w-full" />,
});
export type { Bubble, Pin } from "./map-view";
