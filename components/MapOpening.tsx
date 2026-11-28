"use client";

import { useEffect, useState } from "react";

// Générateur pseudo-aléatoire à graine : mêmes nuages côté serveur et navigateur
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Cloud = {
  x: number;
  y: number;
  s: number;
  layer: number;
  tx: number;
  ty: number;
  delay: number;
  flip: boolean;
};

const PUSH = 280; // distance de fuite, en % de la taille du nuage
const LAYER_COLOR = ["#c3d2e2", "#e4edf6", "#ffffff"]; // arrière, milieu, avant

const CLOUDS: Cloud[] = (() => {
  const r = rng(11);
  const list: Cloud[] = [];
  const COLS = 6;
  const ROWS = 5;
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const x = ((i + 0.5 + (r() - 0.5) * 0.8) / COLS) * 100;
      const y = ((j + 0.5 + (r() - 0.5) * 0.8) / ROWS) * 100;
      const dist = Math.hypot(x - 50, y - 50);
      const ang = dist < 6 ? r() * Math.PI * 2 : Math.atan2(y - 50, x - 50);
      const layer = (i + j * 2) % 3;
      list.push({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        s: Math.round((36 + r() * 16) * 10) / 10,
        layer,
        tx: Math.round(Math.cos(ang) * PUSH),
        ty: Math.round(Math.sin(ang) * PUSH),
        // le centre s'écarte d'abord, les bords ensuite
        delay: Math.round((0.35 + (dist / 70) * 0.55 + layer * 0.06) * 100) / 100,
        flip: r() > 0.5,
      });
    }
  }
  return list.sort((a, b) => a.layer - b.layer);
})();

// [gauche, haut, largeur, hauteur] en % : les bulles qui forment un nuage
const BLOBS = [
  [0, 38, 46, 58],
  [20, 6, 44, 70],
  [42, 22, 44, 66],
  [60, 40, 40, 54],
  [10, 56, 80, 42],
];

export default function MapOpening({ title = "Nos souvenirs" }: { title?: string }) {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setDone(true), reduce ? 0 : 3300);
    return () => clearTimeout(timer);
  }, []);

  if (done) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
      style={{ containerType: "size" }}
      aria-hidden="true"
    >
      {/* ciel de fond : évite tout trou entre les nuages */}
      <div
        className="absolute inset-0"
        style={{
          background: "linear-gradient(#c8dcee, #f1f6fa)",
          animation: "veil-out 1.1s ease-in .95s both",
        }}
      />

      {CLOUDS.map((c, i) => (
        <div
          key={i}
          className="cloud"
          style={
            {
              left: `${c.x}%`,
              top: `${c.y}%`,
              width: `${c.s}cqmax`,
              animationDelay: `${c.delay}s`,
              "--tx": `${c.tx}%`,
              "--ty": `${c.ty}%`,
              "--c": LAYER_COLOR[c.layer],
            } as React.CSSProperties
          }
        >
          <div className="absolute inset-0" style={{ transform: c.flip ? "scaleX(-1)" : undefined }}>
            {BLOBS.map(([l, t, w, h], k) => (
              <div
                key={k}
                className="absolute"
                style={{
                  left: `${l}%`,
                  top: `${t}%`,
                  width: `${w}%`,
                  height: `${h}%`,
                  background: "radial-gradient(closest-side, var(--c) 58%, transparent 100%)",
                }}
              />
            ))}
          </div>
        </div>
      ))}

      <div
        className="absolute inset-0 z-[1] flex flex-col items-center justify-center text-center"
        style={{ animation: "title-out 1.2s ease-in .2s both" }}
      >
        <p className="font-type text-xs uppercase tracking-[0.4em] text-ink/60">
          Carnet de voyage
        </p>
        <h2 className="mt-1 px-6 text-6xl text-ink/80 sm:text-7xl">{title}</h2>
      </div>
    </div>
  );
}
