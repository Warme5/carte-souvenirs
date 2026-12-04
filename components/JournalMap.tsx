"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { Memory } from "@/lib/types";
import { distanceKm, zoomForDistance } from "@/lib/geo";

const fc = (features: object[]) =>
  ({ type: "FeatureCollection", features }) as unknown as GeoJSON.FeatureCollection;

// Punaise du souvenir actif (la couleur passe par le style, jamais par du HTML)
function createPin(color: string) {
  const el = document.createElement("div");
  el.style.color = color;
  el.innerHTML = `<svg class="pin-pop origin-bottom" width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" style="display:block;filter:drop-shadow(0 3px 2px rgba(0,0,0,.35))"><path d="M17 43C17 43 3 27.5 3 17a14 14 0 0 1 28 0c0 10.5-14 26-14 26z" fill="currentColor" stroke="#fff" stroke-width="2"/><circle cx="17" cy="17" r="5.5" fill="#fff" fill-opacity=".9"/></svg>`;
  return el;
}

// Carte du mode journal : elle suit le souvenir affiché dans le journal
export default function JournalMap({
  memories,
  activeId,
  onSelect,
}: {
  memories: Memory[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const prevRef = useRef<Memory | null>(null);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  // Création de la carte
  useEffect(() => {
    if (!containerRef.current) return;

    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const first = memories[0];
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: first ? [first.lng, first.lat] : [2, 30],
      zoom: first ? 6 : 1.5,
      minZoom: 1,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    map.on("styleimagemissing", (e) => {
      if (!map.hasImage(e.id)) {
        map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
      }
    });

    map.on("load", () => {
      map.addSource("journal-path", { type: "geojson", data: fc([]) });
      map.addSource("journal-dots", { type: "geojson", data: fc([]) });
      map.addLayer({
        id: "journal-path",
        type: "line",
        source: "journal-path",
        paint: {
          "line-color": "#b5452f",
          "line-width": 2,
          "line-opacity": 0.6,
          "line-dasharray": [2, 2],
        },
      });
      map.addLayer({
        id: "journal-dots",
        type: "circle",
        source: "journal-dots",
        paint: {
          "circle-radius": 6,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#fffdf6",
          "circle-stroke-width": 2,
        },
      });

      map.on("click", "journal-dots", (e) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) onSelectRef.current(String(id));
      });
      map.on("mouseenter", "journal-dots", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "journal-dots", () => (map.getCanvas().style.cursor = ""));

      setReady(true);
    });

    mapRef.current = map;
    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
      prevRef.current = null;
      setReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Tous les souvenirs : points + fil pointillé dans l'ordre du temps
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    (map.getSource("journal-dots") as maplibregl.GeoJSONSource | undefined)?.setData(
      fc(
        memories.map((m) => ({
          type: "Feature",
          properties: { id: m.id, color: m.marker_color },
          geometry: { type: "Point", coordinates: [m.lng, m.lat] },
        }))
      )
    );
    (map.getSource("journal-path") as maplibregl.GeoJSONSource | undefined)?.setData(
      fc(
        memories.length > 1
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "LineString",
                  coordinates: memories.map((m) => [m.lng, m.lat]),
                },
              },
            ]
          : []
      )
    );
  }, [ready, memories]);

  // Souvenir actif : punaise + déplacement de la carte (zoom selon la distance)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const m = memories.find((x) => x.id === activeId);
    if (!m) return;

    markerRef.current?.remove();
    markerRef.current = new maplibregl.Marker({
      element: createPin(m.marker_color),
      anchor: "bottom",
    })
      .setLngLat([m.lng, m.lat])
      .addTo(map);

    const prev = prevRef.current;
    const km = prev ? distanceKm([prev.lng, prev.lat], [m.lng, m.lat]) : null;
    map.flyTo({
      center: [m.lng, m.lat],
      zoom: km === null ? 6 : zoomForDistance(km),
      duration: km !== null && km < 1.5 ? 1800 : 2600,
      essential: true,
    });
    prevRef.current = m;
  }, [ready, activeId, memories]);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} style={{ position: "absolute", inset: 0 }} />
    </div>
  );
}
