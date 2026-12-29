"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as maplibregl from "maplibre-gl";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { deleteMemory, deleteTrip, moveMemory, moveTripPoints } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import MemoryForm from "@/components/MemoryForm";
import TripForm from "@/components/TripForm";
import Timeline from "@/components/Timeline";
import type { TimelineItem } from "@/components/Timeline";
import CompassRose from "@/components/CompassRose";
import MapOpening from "@/components/MapOpening";
import Sky from "@/components/Sky";
import Birds from "@/components/Birds";
import MapSearch from "@/components/MapSearch";
import type { PlaceResult } from "@/components/MapSearch";
import { distanceKm, zoomForDistance } from "@/lib/geo";
import { createVehicle } from "@/lib/vehicle";
import { TRIP_MODES, buildTrack, pointAt, smoothPath } from "@/lib/trips";
import type { LngLat, Track, Trip, TripMode } from "@/lib/trips";
import type { Memory } from "@/lib/types";

type PresencePayload = { user_id: string; name: string; lat: number; lng: number };
type Tool = "memory" | "trip" | "edit";
type Pin = { marker: maplibregl.Marker; popup: maplibregl.Popup; sig: string };
type Vehicle = {
  marker: maplibregl.Marker;
  setHeading: (deg: number) => void;
  track: Track;
  seconds: number;
  phase: number;
  sig: string;
};

const fc = (features: object[]) =>
  ({ type: "FeatureCollection", features }) as unknown as GeoJSON.FeatureCollection;
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

// Punaise de carte (la couleur passe par le style, jamais par du HTML)
function createPinElement(color: string, animate = false) {
  const el = document.createElement("div");
  el.style.cursor = "pointer";
  el.style.color = color;
  el.setAttribute("role", "button");
  el.innerHTML = `<svg class="${animate ? "pin-pop " : ""}origin-bottom transition-transform duration-150 hover:scale-110" width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" style="display:block;filter:drop-shadow(0 3px 2px rgba(0,0,0,.35))"><path d="M17 43C17 43 3 27.5 3 17a14 14 0 0 1 28 0c0 10.5-14 26-14 26z" fill="currentColor" stroke="#fff" stroke-width="2"/><circle cx="17" cy="17" r="5.5" fill="#fff" fill-opacity=".9"/></svg>`;
  return el;
}

// Aperçu polaroïd : cadre de taille fixe, la photo est recadrée à l'intérieur
function buildPreview(mem: Memory) {
  const wrap = document.createElement("div");
  wrap.className = "w-52 overflow-hidden";
  if (mem.photos.length > 0) {
    const frame = document.createElement("div");
    frame.className = "h-36 w-full overflow-hidden bg-ink/10";
    const img = document.createElement("img");
    img.src = mem.photos[0].url;
    img.alt = "";
    img.className = "h-full w-full object-cover";
    frame.appendChild(img);
    wrap.appendChild(frame);
  }
  const caption = document.createElement("p");
  caption.className = "font-hand mt-1 truncate text-center text-2xl leading-tight text-ink";
  caption.textContent = mem.title;
  wrap.appendChild(caption);
  if (mem.photos.length > 1) {
    const count = document.createElement("p");
    count.className =
      "font-type text-center text-[10px] uppercase tracking-widest text-ink/60";
    count.textContent = `${mem.photos.length} photos`;
    wrap.appendChild(count);
  }
  return wrap;
}

function colorFromId(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 65% 45%)`;
}

function createPersonElement(name: string, color: string, isMe: boolean) {
  const el = document.createElement("div");
  el.className = "relative h-8 w-8";
  const dot = document.createElement("div");
  dot.className =
    "flex h-8 w-8 items-center justify-center rounded-full border-2 border-white font-type text-sm text-white shadow-lg ring-4 ring-white/50";
  dot.style.background = color;
  dot.textContent = (name.charAt(0) || "?").toUpperCase();
  const label = document.createElement("span");
  label.className =
    "absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap bg-paper px-1.5 font-type text-[10px] text-ink shadow";
  label.textContent = isMe ? "Moi" : name;
  el.append(dot, label);
  return el;
}

export default function MemoryMap({
  mapId,
  title,
  memories,
  trips,
  currentUser,
  isOwner,
}: {
  mapId: string;
  title: string;
  memories: Memory[];
  trips: Trip[];
  currentUser: { id: string; name: string };
  isOwner: boolean;
}) {
  const router = useRouter();
  const frameRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<Map<string, Pin>>(new Map());
  const vehiclesRef = useRef<Map<string, Vehicle>>(new Map());
  const draftMarkerRef = useRef<maplibregl.Marker | null>(null);
  const peopleRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const watchRef = useRef<number | null>(null);
  const lastSentRef = useRef(0);
  const toolRef = useRef<Tool>("memory");
  const selectItemRef = useRef<(i: number) => void>(() => {});
  const playFromRef = useRef(0);
  const searchMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [tool, setTool] = useState<Tool>("memory");
  const [tripPoints, setTripPoints] = useState<LngLat[]>([]);
  const [tripMode, setTripMode] = useState<TripMode>("train");
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ lat: number; lng: number } | null>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [liveCount, setLiveCount] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [skyOpen, setSkyOpen] = useState(false);

  const selected = memories.find((m) => m.id === selectedId) ?? null;
  const selectedTrip = trips.find((t) => t.id === selectedTripId) ?? null;
  const isAuthor = selected?.author_id === currentUser.id;

  // Frise : souvenirs et trajets mélangés, par date
  const items = useMemo<TimelineItem[]>(() => {
    const list: TimelineItem[] = [
      ...memories.map((m) => ({
        key: `m:${m.id}`,
        kind: "memory" as const,
        id: m.id,
        date: m.memory_date,
        time: m.memory_time ?? undefined,
        title: m.title,
        thumb: m.photos[0]?.url,
      })),
      ...trips.map((t) => ({
        key: `t:${t.id}`,
        kind: "trip" as const,
        id: t.id,
        date: t.trip_date,
        title: t.title,
        emoji: TRIP_MODES[t.mode].emoji,
        thumb: t.photos[0]?.url,
      })),
    ];
    const at = (i: TimelineItem) => `${i.date}T${i.time ?? "00:00"}`;
    return list.sort((a, b) => at(a).localeCompare(at(b)) || a.key.localeCompare(b.key));
  }, [memories, trips]);

  const visibleKeys = useMemo(
    () => (cursor === null ? null : new Set(items.slice(0, cursor + 1).map((i) => i.key))),
    [items, cursor]
  );
  const visibleMemories = useMemo(
    () => (visibleKeys ? memories.filter((m) => visibleKeys.has(`m:${m.id}`)) : memories),
    [memories, visibleKeys]
  );
  const visibleTrips = useMemo(() => {
    const base = visibleKeys ? trips.filter((t) => visibleKeys.has(`t:${t.id}`)) : trips;
    return editingTripId ? base.filter((t) => t.id !== editingTripId) : base;
  }, [trips, visibleKeys, editingTripId]);

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  // 1. Création de la carte (une seule fois)
  useEffect(() => {
    if (!containerRef.current) return;

    maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [2, 30],
      zoom: 1.5,
      minZoom: 1,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    // Le style OpenFreeMap cite quelques icônes absentes : image vide à la place
    map.on("styleimagemissing", (e) => {
      if (!map.hasImage(e.id)) {
        map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
      }
    });

    map.on("rotate", () => setBearing(map.getBearing()));

    map.on("load", () => {
      const line = { "line-cap": "round", "line-join": "round" } as const;

      map.addSource("trips", { type: "geojson", data: fc([]) });
      map.addLayer({
        id: "trips-halo",
        type: "line",
        source: "trips",
        layout: line,
        paint: {
          "line-color": "#fffdf6",
          "line-width": 8,
          "line-opacity": 0.85,
          "line-dasharray": [0.05, 1],
        },
      });
      map.addLayer({
        id: "trips-line",
        type: "line",
        source: "trips",
        layout: line,
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4,
          "line-dasharray": [0.1, 2],
        },
      });
      map.addLayer({
        id: "trips-hit",
        type: "line",
        source: "trips",
        paint: { "line-color": "#000", "line-width": 18, "line-opacity": 0.01 },
      });

      map.addSource("trip-draft", { type: "geojson", data: fc([]) });
      map.addLayer({
        id: "trip-draft-line",
        type: "line",
        source: "trip-draft",
        filter: ["==", ["geometry-type"], "LineString"],
        layout: line,
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4,
          "line-dasharray": [0.1, 2],
        },
      });
      map.addLayer({
        id: "trip-draft-points",
        type: "circle",
        source: "trip-draft",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 6,
          "circle-color": "#fffdf6",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 3,
        },
      });

      map.on("mouseenter", "trips-hit", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "trips-hit", () => (map.getCanvas().style.cursor = ""));

      setMapReady(true);
    });

    mapRef.current = map;
    const pins = pinsRef.current;
    const vehicles = vehiclesRef.current;
    return () => {
      pins.clear();
      vehicles.clear();
      setMapReady(false);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Clic sur la carte : selon l'outil actif
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (e: maplibregl.MapMouseEvent) => {
      searchMarkerRef.current?.remove();
      searchMarkerRef.current = null;
      if (tool === "edit") return;
      if (tool === "trip") {
        setTripPoints((p) =>
          p.length >= 12 ? p : [...p, [round5(e.lngLat.lng), round5(e.lngLat.lat)]]
        );
        return;
      }
      if (map.getLayer("trips-hit")) {
        const hit = map.queryRenderedFeatures(e.point, { layers: ["trips-hit"] })[0];
        const id = hit?.properties?.id;
        if (id) {
          setSelectedId(null);
          setDraft(null);
          setEditingId(null);
          setSelectedTripId(String(id));
          return;
        }
      }
      setSelectedId(null);
      setSelectedTripId(null);
      setEditingId(null);
      setDraft({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    };

    map.on("click", onClick);
    return () => {
      map.off("click", onClick);
    };
  }, [tool]);

  // 3. Punaises (mise à jour incrémentale : seules les nouvelles s'animent)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pins = pinsRef.current;

    const wanted = new Set(visibleMemories.map((m) => m.id));
    pins.forEach((p, id) => {
      if (!wanted.has(id)) {
        p.popup.remove();
        p.marker.remove();
        pins.delete(id);
      }
    });

    for (const mem of visibleMemories) {
      const sig = `${mem.marker_color}|${mem.lat}|${mem.lng}`;
      const existing = pins.get(mem.id);
      if (existing && existing.sig === sig) {
        existing.popup.setDOMContent(buildPreview(mem));
        continue;
      }
      if (existing) {
        existing.popup.remove();
        existing.marker.remove();
      }

      const el = createPinElement(mem.marker_color, true);
      el.setAttribute("aria-label", mem.title);

      // La bulle se place là où elle tient dans la carte (dessus, dessous, côtés)
      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: "journal-popup",
        maxWidth: "240px",
        offset: {
          center: [0, -22],
          top: [0, 8],
          "top-left": [10, 8],
          "top-right": [-10, 8],
          bottom: [0, -40],
          "bottom-left": [10, -40],
          "bottom-right": [-10, -40],
          left: [18, -22],
          right: [-18, -22],
        },
      }).setDOMContent(buildPreview(mem));

      el.addEventListener("mouseenter", () =>
        popup.setLngLat([mem.lng, mem.lat]).addTo(map)
      );
      el.addEventListener("mouseleave", () => popup.remove());
      el.addEventListener("click", (ev) => {
        ev.stopPropagation(); // évite d'ouvrir le formulaire de création
        popup.remove();
        if (toolRef.current === "edit") return;
        if (toolRef.current === "trip") {
          // en mode trajet, une punaise sert de point de passage
          setTripPoints((p) => (p.length >= 12 ? p : [...p, [mem.lng, mem.lat]]));
          return;
        }
        setDraft(null);
        setEditingId(null);
        setSelectedTripId(null);
        setSelectedId(mem.id);
        map.flyTo({ center: [mem.lng, mem.lat], zoom: Math.max(map.getZoom(), 5) });
      });

      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
        .setLngLat([mem.lng, mem.lat])
        .addTo(map);

      // Mode édition : le drapeau déplacé est enregistré aussitôt
      marker.on("dragend", async () => {
        if (toolRef.current !== "edit") return;
        const { lng, lat } = marker.getLngLat();
        setEditNote("Enregistrement…");
        const result = await moveMemory(
          mem.id,
          Math.round(lat * 1e6) / 1e6,
          Math.round(lng * 1e6) / 1e6
        );
        setEditNote(result.error ?? "Position enregistrée ✓");
        router.refresh();
      });

      pins.set(mem.id, { marker, popup, sig });
    }
  }, [visibleMemories]);

  // Mode édition : les drapeaux de la carte deviennent déplaçables
  useEffect(() => {
    pinsRef.current.forEach((p) => {
      p.marker.setDraggable(tool === "edit");
      p.marker.getElement().style.cursor = tool === "edit" ? "grab" : "pointer";
    });
  }, [tool, visibleMemories]);

  // Mode édition : les points des trajets deviennent déplaçables
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tool !== "edit") return;

    const preview = (coords: LngLat[], color: string) =>
      (map.getSource("trip-draft") as maplibregl.GeoJSONSource | undefined)?.setData(
        fc(
          coords.length >= 2
            ? [
                {
                  type: "Feature",
                  properties: { color },
                  geometry: { type: "LineString", coordinates: smoothPath(coords) },
                },
              ]
            : []
        )
      );

    const all: maplibregl.Marker[] = [];
    for (const t of trips) {
      const color = TRIP_MODES[t.mode].color;
      const handles: maplibregl.Marker[] = [];
      const current = (): LngLat[] =>
        handles.map((h) => {
          const c = h.getLngLat();
          return [round5(c.lng), round5(c.lat)];
        });

      t.points.forEach((pt, i) => {
        const el = document.createElement("div");
        el.className =
          "flex h-7 w-7 cursor-grab items-center justify-center rounded-full border-2 border-white font-type text-[11px] text-white shadow-lg";
        el.style.background = color;
        el.textContent = String(i + 1);
        el.addEventListener("click", (ev) => ev.stopPropagation());

        const marker = new maplibregl.Marker({ element: el, draggable: true })
          .setLngLat(pt)
          .addTo(map);
        marker.on("drag", () => preview(current(), color));
        marker.on("dragend", async () => {
          preview([], color);
          setEditNote("Enregistrement…");
          const result = await moveTripPoints(t.id, current());
          setEditNote(result.error ?? "Trajet enregistré ✓");
          router.refresh();
        });
        handles.push(marker);
      });
      all.push(...handles);
    }
    return () => all.forEach((m) => m.remove());
  }, [tool, trips]);

  // Le message du mode édition disparaît tout seul
  useEffect(() => {
    if (!editNote || editNote === "Enregistrement…") return;
    const timer = setTimeout(() => setEditNote(null), 3500);
    return () => clearTimeout(timer);
  }, [editNote]);

  // 4. Punaise provisoire pendant la création d'un souvenir
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    draftMarkerRef.current?.remove();
    draftMarkerRef.current = null;
    if (draft) {
      draftMarkerRef.current = new maplibregl.Marker({
        element: createPinElement("#3a2e28"),
        anchor: "bottom",
      })
        .setLngLat([draft.lng, draft.lat])
        .addTo(map);
    }
  }, [draft]);

  // 5. Trajets : courbes en pointillés + véhicules
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource("trips") as maplibregl.GeoJSONSource | undefined;
    src?.setData(
      fc(
        visibleTrips.map((t) => ({
          type: "Feature",
          properties: { id: t.id, color: TRIP_MODES[t.mode].color },
          geometry: { type: "LineString", coordinates: smoothPath(t.points) },
        }))
      )
    );

    const vehicles = vehiclesRef.current;
    const wanted = new Set(visibleTrips.map((t) => t.id));
    vehicles.forEach((v, id) => {
      if (!wanted.has(id)) {
        v.marker.remove();
        vehicles.delete(id);
      }
    });

    for (const t of visibleTrips) {
      const sig = `${t.mode}|${JSON.stringify(t.points)}`;
      const existing = vehicles.get(t.id);
      if (existing && existing.sig === sig) continue;
      existing?.marker.remove();

      const { el, setHeading } = createVehicle(t.mode);
      const track = buildTrack(smoothPath(t.points));
      const seconds = TRIP_MODES[t.mode].seconds;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat(track.path[0])
        .addTo(map);
      vehicles.set(t.id, {
        marker,
        setHeading,
        track,
        seconds,
        phase: Math.random() * seconds,
        sig,
      });
    }
  }, [mapReady, visibleTrips]);

  // 6. Tracé en cours
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const src = map.getSource("trip-draft") as maplibregl.GeoJSONSource | undefined;
    const color = TRIP_MODES[tripMode].color;
    const features: object[] = [];
    if (tool === "trip") {
      if (tripPoints.length >= 2) {
        features.push({
          type: "Feature",
          properties: { color },
          geometry: { type: "LineString", coordinates: smoothPath(tripPoints) },
        });
      }
    }
    src?.setData(fc(features));
  }, [mapReady, tool, tripPoints, tripMode]);

  // 6 bis. Points du tracé : repères numérotés que l'on peut glisser
  useEffect(() => {
    const map = mapRef.current;
    if (!map || tool !== "trip") return;

    const markers = tripPoints.map((p, i) => {
      const el = document.createElement("div");
      el.className =
        "flex h-6 w-6 cursor-grab items-center justify-center rounded-full border-2 border-white bg-ink font-type text-[11px] text-white shadow-lg";
      el.textContent = String(i + 1);
      el.addEventListener("click", (ev) => ev.stopPropagation());
      const marker = new maplibregl.Marker({ element: el, draggable: true })
        .setLngLat(p)
        .addTo(map);
      marker.on("dragend", () => {
        const { lng, lat } = marker.getLngLat();
        setTripPoints((prev) =>
          prev.map((q, j) => (j === i ? [round5(lng), round5(lat)] : q))
        );
      });
      return marker;
    });
    return () => markers.forEach((m) => m.remove());
  }, [tool, tripPoints]);

  // 7. Animation des véhicules le long de leur trajet
  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const map = mapRef.current;
      if (map) {
        const bearingNow = map.getBearing();
        vehiclesRef.current.forEach((v) => {
          const t = (((now / 1000 + v.phase) % v.seconds) / v.seconds) % 1;
          const { lngLat, angle } = pointAt(v.track, t);
          v.marker.setLngLat(lngLat);
          v.setHeading(angle - bearingNow);
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // 8. Canal privé : positions en direct des membres
  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    const people = peopleRef.current;

    const renderPeople = (state: Record<string, PresencePayload[]>) => {
      const map = mapRef.current;
      if (!map) return;
      const seen = new Set<string>();

      for (const [key, metas] of Object.entries(state)) {
        const p = metas[metas.length - 1];
        if (!p || typeof p.lat !== "number" || typeof p.lng !== "number") continue;
        seen.add(key);
        const existing = people.get(key);
        if (existing) {
          existing.setLngLat([p.lng, p.lat]);
        } else {
          const el = createPersonElement(
            String(p.name ?? "?"),
            colorFromId(key),
            key === currentUser.id
          );
          people.set(
            key,
            new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map)
          );
        }
      }

      people.forEach((m, key) => {
        if (!seen.has(key)) {
          m.remove();
          people.delete(key);
        }
      });
      setLiveCount(seen.size);
    };

    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const ch = supabase.channel(`map:${mapId}`, {
        config: { private: true, presence: { key: currentUser.id } },
      });
      ch.on("presence", { event: "sync" }, () =>
        renderPeople(ch.presenceState<PresencePayload>())
      );
      ch.subscribe((status, err) => {
        if (status === "CHANNEL_ERROR") console.error("Realtime :", err);
      });
      channel = ch;
      channelRef.current = ch;
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
      channelRef.current = null;
      people.forEach((m) => m.remove());
      people.clear();
    };
  }, [mapId, currentUser.id]);

  // 9. Synchronisation en direct des souvenirs et des trajets
  useEffect(() => {
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;

    const refreshSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 400);
    };

    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`sync:${mapId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "memories", filter: `map_id=eq.${mapId}` },
          refreshSoon
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "memories" }, refreshSoon)
        .on("postgres_changes", { event: "*", schema: "public", table: "memory_photos" }, refreshSoon)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "trips", filter: `map_id=eq.${mapId}` },
          refreshSoon
        )
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "trips" }, refreshSoon)
        .on("postgres_changes", { event: "*", schema: "public", table: "trip_photos" }, refreshSoon)
        .subscribe();
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [mapId, router]);

  // Arrêt du suivi si on quitte la page
  useEffect(() => {
    return () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    };
  }, []);

  // Lecture automatique de la frise
  useEffect(() => {
    selectItemRef.current = selectItem;
  });
  useEffect(() => {
    if (!playing) return;
    let i = playFromRef.current;
    selectItemRef.current(i);
    const timer = setInterval(() => {
      i += 1;
      if (i >= items.length) {
        setPlaying(false);
        setCursor(null);
        return;
      }
      selectItemRef.current(i);
    }, 3500);
    return () => clearInterval(timer);
  }, [playing, items.length]);

  // Point de repère d'un élément de la frise (souvenir, ou arrivée d'un trajet)
  function pointOf(it: TimelineItem): [number, number] | null {
    if (it.kind === "memory") {
      const m = memories.find((x) => x.id === it.id);
      return m ? [m.lng, m.lat] : null;
    }
    const t = trips.find((x) => x.id === it.id);
    return t ? t.points[t.points.length - 1] : null;
  }

  // Recherche : aller voir un souvenir du carnet
  function focusMemory(id: string) {
    const map = mapRef.current;
    const m = memories.find((x) => x.id === id);
    if (!m) return;
    setTool("memory");
    setDraft(null);
    setEditingId(null);
    setSelectedTripId(null);
    setSelectedId(m.id);
    map?.flyTo({ center: [m.lng, m.lat], zoom: Math.max(map.getZoom(), 12), duration: 2000 });
  }

  // Recherche : aller voir un lieu du monde, avec un repère sur lequel cliquer
  function focusPlace(p: PlaceResult) {
    const map = mapRef.current;
    if (!map) return;
    searchMarkerRef.current?.remove();

    const el = createPinElement("#3a2e28", true);
    el.title = `${p.label}\nClique pour ${toolRef.current === "trip" ? "ajouter un point du trajet" : "ajouter un souvenir ici"}`;
    const marker = new maplibregl.Marker({ element: el, anchor: "bottom" })
      .setLngLat([p.lng, p.lat])
      .addTo(map);
    el.addEventListener("click", (ev) => {
      ev.stopPropagation();
      marker.remove();
      searchMarkerRef.current = null;
      if (toolRef.current === "trip") {
        setTripPoints((pts) => (pts.length >= 12 ? pts : [...pts, [round5(p.lng), round5(p.lat)]]));
        return;
      }
      setSelectedId(null);
      setSelectedTripId(null);
      setEditingId(null);
      setDraft({ lat: p.lat, lng: p.lng });
    });
    searchMarkerRef.current = marker;

    if (p.bbox) {
      map.fitBounds(
        [
          [p.bbox[0], p.bbox[1]],
          [p.bbox[2], p.bbox[3]],
        ],
        { padding: 70, maxZoom: 16, duration: 2000 }
      );
    } else {
      map.flyTo({ center: [p.lng, p.lat], zoom: 14, duration: 2000 });
    }
  }

  function selectItem(index: number) {
    const map = mapRef.current;
    const it = items[index];
    if (!it) return;
    setCursor(index);
    setDraft(null);
    setEditingId(null);

    if (it.kind === "memory") {
      const m = memories.find((x) => x.id === it.id);
      if (!m) return;
      setSelectedTripId(null);
      setSelectedId(m.id);
      // Deux souvenirs consécutifs très proches : on zoome presque au maximum
      const prev = index > 0 ? pointOf(items[index - 1]) : null;
      const km = prev ? distanceKm(prev, [m.lng, m.lat]) : null;
      map?.flyTo({
        center: [m.lng, m.lat],
        zoom: km === null ? 6 : zoomForDistance(km),
        duration: km !== null && km < 1.5 ? 2200 : 3000,
        essential: true,
      });
    } else {
      const t = trips.find((x) => x.id === it.id);
      if (!t) return;
      setSelectedId(null);
      setSelectedTripId(t.id);
      const bounds = new maplibregl.LngLatBounds(t.points[0], t.points[0]);
      t.points.forEach((p) => bounds.extend(p));
      map?.fitBounds(bounds, { padding: 90, maxZoom: 8 });
    }
  }

  function startEditTrip(trip: Trip) {
    setTool("trip");
    setTripPoints(trip.points);
    setTripMode(trip.mode);
    setEditingTripId(trip.id);
    setDraft(null);
    setSelectedId(null);
    setSelectedTripId(null);
    setEditingId(null);
  }

  function switchTool(next: Tool) {
    setTool(next);
    setEditNote(null);
    setEditingTripId(null);
    setTripPoints([]);
    setDraft(null);
    setSelectedId(null);
    setSelectedTripId(null);
    setEditingId(null);
  }

  function startSharing() {
    if (!("geolocation" in navigator)) {
      setGeoError("La localisation n'est pas disponible sur cet appareil.");
      return;
    }
    setGeoError(null);
    lastSentRef.current = 0;

    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentRef.current < 3000) return;
        lastSentRef.current = now;
        channelRef.current?.track({
          user_id: currentUser.id,
          name: currentUser.name,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? "Autorisation refusée : autorise la localisation pour ce site dans ton navigateur."
            : "Position indisponible pour le moment."
        );
        stopSharing();
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );
    setSharing(true);
  }

  function stopSharing() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    channelRef.current?.untrack();
    setSharing(false);
  }

  async function handleDelete(memory: Memory) {
    if (!window.confirm(`Supprimer « ${memory.title} » et ses photos ?`)) return;
    setDeleting(true);
    const result = await deleteMemory(memory.id);
    setDeleting(false);
    if (result.error) {
      window.alert(result.error);
      return;
    }
    setSelectedId(null);
    router.refresh();
  }

  async function handleDeleteTrip(trip: Trip) {
    if (!window.confirm(`Supprimer le trajet « ${trip.title} » ?`)) return;
    setDeleting(true);
    const result = await deleteTrip(trip.id);
    setDeleting(false);
    if (result.error) {
      window.alert(result.error);
      return;
    }
    setSelectedTripId(null);
    router.refresh();
  }

  const panelClass =
    "absolute inset-x-0 bottom-0 z-10 max-h-[62%] overflow-y-auto rounded-t-2xl border-2 border-dashed border-kraft/60 bg-leather/95 p-4 sm:p-5 text-paper shadow-2xl ring-4 ring-leather/40 backdrop-blur sm:inset-y-3 sm:left-auto sm:right-3 sm:max-h-none sm:w-96 sm:rounded-2xl";
  const toolClass = (active: boolean) =>
    `flex h-10 w-10 items-center justify-center border-2 text-lg shadow sm:h-auto sm:w-auto sm:px-2 sm:py-1 sm:font-type sm:text-[11px] sm:uppercase sm:tracking-widest ${
      active ? "border-ink bg-ink text-paper" : "border-ink/60 bg-paper/95 text-ink"
    }`;

  return (
    <div className="space-y-2 sm:space-y-3">
      <Timeline
        items={items}
        cursor={cursor}
        playing={playing}
        onSelect={(i) => {
          setPlaying(false);
          selectItem(i);
        }}
        onShowAll={() => {
          setPlaying(false);
          setCursor(null);
        }}
        onPlay={(from) => {
          playFromRef.current = from;
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
      />

      <div
        ref={frameRef}
        className="relative h-[calc(100svh-9.5rem)] min-h-[360px] overflow-hidden rounded-md border-4 border-[#fffdf6] shadow-[0_12px_30px_rgba(58,46,40,0.35)] ring-1 ring-ink/30 sm:h-[calc(100svh-17rem)] sm:min-h-[420px] sm:border-[10px]"
      >
        <div
          ref={containerRef}
          style={{
            position: "absolute",
            inset: 0,
            animation: "map-settle 2.8s cubic-bezier(0.2, 0.7, 0.2, 1) both",
          }}
        />

        {/* Oiseaux : seulement sur grand écran, pour ne pas encombrer le téléphone */}
        <div className="hidden sm:contents">
          <Birds kind="day" />
          <Birds kind="night" />
        </div>
        <Sky mapRef={mapRef} frameRef={frameRef} mapReady={mapReady} mobileOpen={skyOpen} />
        <MapOpening title={title} />

        {/* Recherche */}
        <div className="absolute left-2 right-12 top-2 z-20 sm:left-1/2 sm:right-auto sm:top-3 sm:w-96 sm:-translate-x-1/2">
          <MapSearch memories={memories} onPickMemory={focusMemory} onPickPlace={focusPlace} />
        </div>

        {/* Tampon : compteur (grand écran) */}
        <div className="absolute left-3 top-3 z-10 hidden -rotate-3 border-2 border-stamp bg-paper/85 px-3 py-1 font-type text-xs uppercase tracking-widest text-stamp sm:block">
          {cursor === null
            ? `${memories.length} souvenir${memories.length > 1 ? "s" : ""}`
            : `${visibleMemories.length}/${memories.length} souvenirs`}
          {liveCount > 0 && ` · ${liveCount} en direct`}
        </div>

        {/* Outils : icônes seules sur téléphone */}
        <div className="absolute left-2 top-14 z-10 flex flex-col items-start gap-1.5 sm:left-3 sm:gap-1">
          <button
            type="button"
            onClick={() => switchTool("memory")}
            aria-label="Souvenirs"
            className={toolClass(tool === "memory")}
          >
            <span className="sm:hidden">📍</span>
            <span className="hidden sm:inline">📍 Souvenir</span>
          </button>
          <button
            type="button"
            onClick={() => switchTool("trip")}
            aria-label="Trajets"
            className={toolClass(tool === "trip")}
          >
            <span className="sm:hidden">🛤</span>
            <span className="hidden sm:inline">🛤 Trajet</span>
          </button>
          <button
            type="button"
            onClick={() => switchTool("edit")}
            aria-label="Mode édition"
            className={toolClass(tool === "edit")}
          >
            <span className="sm:hidden">✏️</span>
            <span className="hidden sm:inline">✏️ Édition</span>
          </button>
          <button
            type="button"
            onClick={() => setSkyOpen((o) => !o)}
            aria-label="Heure de la journée"
            className={`${toolClass(skyOpen)} sm:hidden`}
          >
            ☀️
          </button>
        </div>

        {/* Mode édition : consignes et état de l'enregistrement */}
        {tool === "edit" && (
          <div className="absolute left-14 right-2 top-14 z-10 border-2 border-ink bg-paper/95 px-3 py-2 font-type text-xs text-ink shadow sm:left-1/2 sm:right-auto sm:w-[30rem] sm:-translate-x-1/2">
            <p className="font-hand text-xl leading-tight">✏️ Mode édition</p>
            <p>
              Glisse un drapeau ou un point numéroté pour le déplacer : l'enregistrement est
              automatique. Tous les membres de la carte peuvent modifier les souvenirs et les
              trajets.
            </p>
            {editNote && <p className="mt-1 text-stamp">{editNote}</p>}
            <button
              type="button"
              onClick={() => switchTool("memory")}
              className="mt-2 border-2 border-ink bg-ink px-3 py-1.5 uppercase tracking-widest text-paper"
            >
              Terminer
            </button>
          </div>
        )}

        {/* Partage de position */}
        <div className="absolute bottom-2 left-2 z-[6] flex flex-col-reverse items-start gap-2 sm:bottom-8 sm:left-3">
          <button
            type="button"
            onClick={sharing ? stopSharing : startSharing}
            aria-label={sharing ? "Arrêter de partager ma position" : "Partager ma position"}
            className={`flex h-10 w-10 items-center justify-center border-2 text-lg shadow sm:h-auto sm:w-auto sm:px-3 sm:py-2 sm:font-type sm:text-xs sm:uppercase sm:tracking-widest ${
              sharing ? "border-stamp bg-stamp text-paper" : "border-ink/70 bg-paper/95 text-ink"
            }`}
          >
            <span className="sm:hidden">{sharing ? "📡" : "🧭"}</span>
            <span className="hidden sm:inline">
              {sharing ? "📍 Position partagée · arrêter" : "📍 Partager ma position"}
            </span>
          </button>
          {geoError && (
            <p className="max-w-[14rem] bg-paper p-2 font-type text-xs text-stamp shadow">{geoError}</p>
          )}
        </div>

        <CompassRose
          bearing={bearing}
          onReset={() => mapRef.current?.easeTo({ bearing: 0, pitch: 0 })}
        />

        {tool === "memory" && (draft || selected || selectedTrip) && (
          <div className="pointer-events-none absolute inset-0 z-[5] bg-ink/20" />
        )}

        {tool === "trip" && (
          <div className={panelClass}>
            <TripForm
              key={editingTripId ?? "new"}
              mapId={mapId}
              points={tripPoints}
              mode={tripMode}
              initial={trips.find((t) => t.id === editingTripId)}
              onModeChange={setTripMode}
              onUndo={() => setTripPoints((p) => p.slice(0, -1))}
              onClear={() => setTripPoints([])}
              onCancel={() => switchTool("memory")}
              onDone={() => {
                switchTool("memory");
                router.refresh();
              }}
            />
          </div>
        )}

        {tool === "memory" && draft && (
          <div className={panelClass}>
            <MemoryForm
              key={`${draft.lat}-${draft.lng}`}
              mapId={mapId}
              mode="create"
              lat={draft.lat}
              lng={draft.lng}
              onCancel={() => setDraft(null)}
              onDone={() => {
                setDraft(null);
                router.refresh();
              }}
            />
          </div>
        )}

        {tool === "memory" && selectedTrip && (
          <div className={panelClass}>
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-4xl leading-none">{selectedTrip.title}</h2>
                <button
                  onClick={() => setSelectedTripId(null)}
                  className="text-kraft hover:text-paper"
                  aria-label="Fermer"
                >
                  ✕
                </button>
              </div>
              <p className="font-type text-sm text-kraft">
                {TRIP_MODES[selectedTrip.mode].emoji} {TRIP_MODES[selectedTrip.mode].label}
              </p>
              <span className="inline-block -rotate-3 border-2 border-stamp px-2 py-0.5 font-type text-xs uppercase tracking-widest text-[#e8806a]">
                {new Date(selectedTrip.trip_date + "T00:00:00").toLocaleDateString("fr-FR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </span>
              <p className="font-type text-xs text-paper/60">Ajouté par {selectedTrip.author_name}</p>
              {selectedTrip.photos.length > 0 && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  {selectedTrip.photos.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setLightbox(p.url)}
                      className="bg-[#fffdf6] p-1.5 pb-5 shadow-lg transition hover:-translate-y-0.5 odd:-rotate-2 even:rotate-2"
                    >
                      <img
                        src={p.url}
                        alt=""
                        loading="lazy"
                        className="aspect-square w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
              {selectedTrip.description && (
                <p className="whitespace-pre-wrap pt-1 font-hand text-2xl leading-snug text-paper/90">
                  {selectedTrip.description}
                </p>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => startEditTrip(selectedTrip)}
                  className="flex-1 rounded-md border border-kraft/70 py-2 font-type text-xs uppercase tracking-widest text-kraft hover:bg-kraft hover:text-leather"
                >
                  ✏️ Modifier
                </button>
                {(selectedTrip.author_id === currentUser.id || isOwner) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTrip(selectedTrip)}
                    disabled={deleting}
                    className="flex-1 rounded-md border border-stamp/70 py-2 font-type text-xs uppercase tracking-widest text-[#e8806a] hover:bg-stamp hover:text-paper disabled:opacity-50"
                  >
                    {deleting ? "Suppression…" : "🗑 Arracher"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {tool === "memory" && selected && (
          <div className={panelClass}>
            {editingId === selected.id ? (
              <MemoryForm
                key={selected.id}
                mapId={mapId}
                mode="edit"
                lat={selected.lat}
                lng={selected.lng}
                initial={selected}
                onCancel={() => setEditingId(null)}
                onDone={() => {
                  setEditingId(null);
                  router.refresh();
                }}
              />
            ) : (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-4xl leading-none">{selected.title}</h2>
                  <button
                    onClick={() => setSelectedId(null)}
                    className="text-kraft hover:text-paper"
                    aria-label="Fermer"
                  >
                    ✕
                  </button>
                </div>

                <span className="inline-block -rotate-3 border-2 border-stamp px-2 py-0.5 font-type text-xs uppercase tracking-widest text-[#e8806a]">
                  {new Date(selected.memory_date + "T00:00:00").toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  })}
                  {selected.memory_time && ` · ${selected.memory_time}`}
                </span>
                {selected.place_name && (
                  <p className="font-type text-xs text-kraft">📍 {selected.place_name}</p>
                )}
                <p className="font-type text-xs text-paper/60">Ajouté par {selected.author_name}</p>

                {selected.photos.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    {selected.photos.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setLightbox(p.url)}
                        className="bg-[#fffdf6] p-1.5 pb-5 shadow-lg transition hover:-translate-y-0.5 odd:-rotate-2 even:rotate-2"
                      >
                        <img
                          src={p.url}
                          alt=""
                          loading="lazy"
                          className="aspect-square w-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}

                {selected.description && (
                  <p className="whitespace-pre-wrap pt-1 font-hand text-2xl leading-snug text-paper/90">
                    {selected.description}
                  </p>
                )}

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(selected.id)}
                    className="flex-1 rounded-md border border-kraft/70 py-2 font-type text-xs uppercase tracking-widest text-kraft hover:bg-kraft hover:text-leather"
                  >
                    ✏️ Modifier
                  </button>
                  {(isAuthor || isOwner) && (
                    <button
                      type="button"
                      onClick={() => handleDelete(selected)}
                      disabled={deleting}
                      className="flex-1 rounded-md border border-stamp/70 py-2 font-type text-xs uppercase tracking-widest text-[#e8806a] hover:bg-stamp hover:text-paper disabled:opacity-50"
                    >
                      {deleting ? "Suppression…" : "🗑 Arracher"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {lightbox && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
            onClick={() => setLightbox(null)}
          >
            <img
              src={lightbox}
              alt=""
              className="max-h-full max-w-full bg-[#fffdf6] object-contain p-2"
            />
          </div>
        )}
      </div>
    </div>
  );
}
