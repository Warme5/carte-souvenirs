"use client";

import { useEffect, useRef, useState } from "react";

export type TimelineItem = {
  key: string;
  kind: "memory" | "trip";
  id: string;
  date: string;
  time?: string;
  title: string;
  thumb?: string;
  emoji?: string;
};

function formatDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function Timeline({
  items,
  cursor,
  playing,
  onSelect,
  onShowAll,
  onPlay,
  onPause,
}: {
  items: TimelineItem[];
  cursor: number | null;
  playing: boolean;
  onSelect: (index: number) => void;
  onShowAll: () => void;
  onPlay: (from: number) => void;
  onPause: () => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // Sur téléphone, la frise est repliée par défaut pour laisser la place à la carte
  const [stripOpen, setStripOpen] = useState(false);

  useEffect(() => {
    if (cursor === null) return;
    refs.current[cursor]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [cursor]);

  if (items.length === 0) {
    return (
      <div className="border-2 border-dashed border-ink/30 bg-paper/70 px-3 py-2 font-hand text-lg text-ink/70 sm:px-4 sm:py-3 sm:text-xl">
        Ta frise chronologique apparaîtra avec ton premier souvenir…
      </div>
    );
  }

  const hasStart = cursor !== null;
  const current = hasStart ? items[cursor] : undefined;

  return (
    <div className="rounded-md border-2 border-ink/20 bg-paper/90 p-1.5 shadow sm:flex sm:items-stretch sm:gap-3 sm:p-2">
      <div className="flex items-center gap-1.5 sm:flex-none sm:flex-col sm:justify-center sm:gap-1">
        <button
          type="button"
          onClick={() => (playing ? onPause() : onPlay(cursor ?? 0))}
          title={
            hasStart
              ? "Rejouer à partir du souvenir sélectionné"
              : "Rejouer depuis le début (clique d'abord un souvenir pour choisir le départ)"
          }
          className="border-2 border-stamp bg-stamp px-2 py-1.5 font-type text-[10px] uppercase tracking-widest text-paper sm:py-1"
        >
          {playing ? "⏸ Pause" : hasStart ? "▶ Depuis ici" : "▶ Rejouer"}
        </button>
        {hasStart && !playing && (
          <button
            type="button"
            onClick={() => onPlay(0)}
            title="Rejouer depuis le tout début"
            className="border-2 border-stamp px-2 py-1.5 font-type text-[10px] uppercase tracking-widest text-stamp sm:py-1"
          >
            ⏮ Début
          </button>
        )}
        <button
          type="button"
          onClick={onShowAll}
          className="border-2 border-ink/50 px-2 py-1.5 font-type text-[10px] uppercase tracking-widest text-ink sm:py-1"
        >
          Tout voir
        </button>

        {/* Téléphone : titre du souvenir affiché + bouton pour ouvrir la frise */}
        <span className="min-w-0 flex-1 truncate text-right font-hand text-lg leading-none text-ink/80 sm:hidden">
          {current ? current.title : ""}
        </span>
        <button
          type="button"
          onClick={() => setStripOpen((o) => !o)}
          aria-expanded={stripOpen}
          className="border-2 border-ink/50 px-2 py-1.5 font-type text-[10px] uppercase tracking-widest text-ink sm:hidden"
        >
          Frise {stripOpen ? "▴" : "▾"}
        </button>
      </div>

      <div
        className={`mt-1.5 min-w-0 overflow-x-auto sm:mt-0 sm:block sm:flex-1 ${
          stripOpen ? "block" : "hidden"
        }`}
      >
        <div className="relative flex w-max gap-2 pb-1">
          {items.map((it, i) => {
            const dim = cursor !== null && i > cursor;
            const active = cursor === i;
            return (
              <button
                key={it.key}
                type="button"
                ref={(el) => {
                  refs.current[i] = el;
                }}
                onClick={() => onSelect(i)}
                className={`relative flex w-24 flex-col items-center gap-1 px-1 transition sm:w-28 ${
                  dim ? "opacity-35" : ""
                }`}
              >
                <span className="flex h-8 flex-col items-center justify-center font-type text-[10px] uppercase leading-tight tracking-wider text-ink/70">
                  {formatDate(it.date)}
                  {it.time && <span className="text-stamp">{it.time}</span>}
                </span>
                <span
                  className={`relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 bg-paper text-lg ${
                    active ? "border-stamp ring-2 ring-stamp/40" : "border-ink/50"
                  }`}
                >
                  {it.thumb ? (
                    <img src={it.thumb} alt="" className="h-full w-full object-cover" />
                  ) : it.kind === "trip" ? (
                    it.emoji
                  ) : (
                    "📍"
                  )}
                </span>
                <span className="line-clamp-1 w-full text-center font-hand text-lg leading-none text-ink">
                  {it.title}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
