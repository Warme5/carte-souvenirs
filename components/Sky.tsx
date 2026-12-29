"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import { LIGHTHOUSES, createLighthouseElement } from "@/lib/lighthouses";
import { clockText, dayNight } from "@/lib/daynight";

type Mode = "real" | "fast" | "manual";
const FAST_SECONDS = 90; // une journée complète en mode accéléré

export default function Sky({
  mapRef,
  frameRef,
  mapReady,
  mobileOpen,
}: {
  mapRef: React.RefObject<maplibregl.Map | null>;
  frameRef: React.RefObject<HTMLDivElement | null>;
  mapReady: boolean;
  mobileOpen: boolean;
}) {
  const tintRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<Mode>("real");
  const manualRef = useRef(0.5);
  const fastRef = useRef({ t0: 0, p0: 0 });
  const phaseRef = useRef(0.5);

  const [mode, setMode] = useState<Mode>("real");
  const [clock, setClock] = useState({ phase: 0.5, text: "12:00", icon: "☀️" });

  // Teinte + étoiles (sous les punaises), phares, échelle selon le zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    map.getCanvasContainer().style.isolation = "isolate";
    const tint = document.createElement("div");
    tint.className = "daynight-tint";
    const stars = document.createElement("div");
    stars.className = "daynight-stars";
    map.getCanvas().after(tint, stars);
    tintRef.current = tint;

    const markers = LIGHTHOUSES.map((l) =>
      new maplibregl.Marker({ element: createLighthouseElement(), anchor: "bottom" })
        .setLngLat([l.lng, l.lat])
        .addTo(map)
    );

    const onZoom = () =>
      frameRef.current?.style.setProperty(
        "--lh",
        String(Math.min(1.2, Math.max(0.6, 0.5 + map.getZoom() * 0.1)))
      );
    map.on("zoom", onZoom);
    onZoom();

    return () => {
      map.off("zoom", onZoom);
      markers.forEach((m) => m.remove());
      tint.remove();
      stars.remove();
      tintRef.current = null;
    };
  }, [mapRef, frameRef, mapReady]);

  // Boucle : calcule la phase du jour et l'applique
  useEffect(() => {
    let raf = 0;
    let lastClock = 0;

    const tick = (now: number) => {
      let phase: number;
      if (modeRef.current === "fast") {
        const f = fastRef.current;
        phase = (f.p0 + (now - f.t0) / 1000 / FAST_SECONDS) % 1;
      } else if (modeRef.current === "manual") {
        phase = manualRef.current;
      } else {
        const d = new Date();
        phase = (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400;
      }
      phaseRef.current = phase;

      const sky = dayNight(phase);
      if (tintRef.current) tintRef.current.style.background = sky.tint;
      frameRef.current?.style.setProperty("--night", sky.night.toFixed(3));

      if (now - lastClock > 400) {
        lastClock = now;
        setClock({ phase, text: clockText(phase), icon: sky.sunUp ? "☀️" : "🌙" });
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [frameRef]);

  function chooseMode(next: Mode) {
    if (next === "fast") {
      fastRef.current = { t0: performance.now(), p0: phaseRef.current };
    }
    modeRef.current = next;
    setMode(next);
  }

  function onSlide(minutes: number) {
    manualRef.current = minutes / 1439;
    modeRef.current = "manual";
    setMode("manual");
    setClock((c) => ({ ...c, phase: manualRef.current, text: clockText(manualRef.current) }));
  }

  const btn = (active: boolean) =>
    `border px-1.5 py-0.5 uppercase tracking-wider ${
      active ? "border-ink bg-ink text-paper" : "border-ink/50"
    }`;

  return (
    <div
      className={`absolute left-14 top-14 z-10 items-center gap-2 border-2 border-ink/60 bg-paper/95 px-2 py-1.5 font-type text-[11px] text-ink shadow sm:left-3 sm:top-[10.25rem] sm:flex sm:bg-paper/90 sm:py-1 ${
        mobileOpen ? "flex" : "hidden"
      }`}
    >
      <span className="text-base leading-none">{clock.icon}</span>
      <input
        type="range"
        min={0}
        max={1439}
        value={Math.round(clock.phase * 1439)}
        onChange={(e) => onSlide(Number(e.target.value))}
        aria-label="Heure de la journée"
        className="w-24 accent-[#b5452f]"
      />
      <span className="w-9 tabular-nums">{clock.text}</span>
      <button type="button" onClick={() => chooseMode("real")} className={btn(mode === "real")}>
        Auto
      </button>
      <button
        type="button"
        onClick={() => chooseMode("fast")}
        title="Journée accélérée"
        className={btn(mode === "fast")}
      >
        ⏩
      </button>
    </div>
  );
}
