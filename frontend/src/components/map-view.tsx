"use client";

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { AMMAN_CENTER } from "@/lib/geo";
import { shortPrice } from "@/lib/utils";

export interface Pin { id: number; lat: number; lng: number; price: number; signal?: string | null; label?: string }
export interface Bubble { key: string; lat: number; lng: number; value: number; label: string; color: string; radius: number }

function FitBounds({ pins, enabled }: { pins: Pin[]; enabled: boolean }) {
  const map = useMap();
  const key = pins.map((p) => p.id).join(",");
  useEffect(() => {
    if (!enabled || pins.length === 0) return;
    const bounds = L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, map]);
  return null;
}

function BoundsWatcher({ onMove }: { onMove?: (bbox: string) => void }) {
  useMapEvents({
    moveend(e) {
      if (!onMove) return;
      const b = e.target.getBounds();
      onMove([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((x: number) => x.toFixed(4)).join(","));
    },
  });
  return null;
}

export default function MapView({ pins = [], bubbles = [], active, onSelect, onHover, onMove, fit = true, zoom = 12, center, className }: {
  pins?: Pin[]; bubbles?: Bubble[]; active?: number | null; onSelect?: (id: number) => void; onHover?: (id: number | null) => void;
  onMove?: (bbox: string) => void; fit?: boolean; zoom?: number; center?: [number, number]; className?: string;
}) {
  const icons = useMemo(() => new Map(pins.map((p) => [p.id, L.divIcon({
    className: `price-pin ${p.id === active ? "active" : ""} ${p.signal === "below" ? "below" : ""}`,
    html: `<span>${p.label ?? shortPrice(p.price)}</span>`,
    iconSize: [0, 0],
  })])), [pins, active]);

  return (
    <MapContainer center={center ?? AMMAN_CENTER} zoom={zoom} scrollWheelZoom className={className ?? "h-full w-full"} attributionControl>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      {bubbles.map((b) => (
        <CircleMarker key={b.key} center={[b.lat, b.lng]} radius={b.radius} pathOptions={{ color: b.color, fillColor: b.color, fillOpacity: 0.35, weight: 2 }}>
          <Tooltip direction="top" permanent={false}>{b.label}</Tooltip>
        </CircleMarker>
      ))}
      {pins.map((p) => (
        <Marker key={p.id} position={[p.lat, p.lng]} icon={icons.get(p.id)} zIndexOffset={p.id === active ? 1000 : 0}
          eventHandlers={{ click: () => onSelect?.(p.id), mouseover: () => onHover?.(p.id), mouseout: () => onHover?.(null) }} />
      ))}
      <FitBounds pins={pins} enabled={fit} />
      <BoundsWatcher onMove={onMove} />
    </MapContainer>
  );
}
