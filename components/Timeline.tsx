"use client";

import { useEffect, useRef } from "react";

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
      <div className="border-2 border-dashed border-ink/30 bg-paper/70 px-4 py-3 font-hand text-xl text-ink/70">
        Ta frise chronologique apparaîtra avec ton premier souvenir…
      </div>
    );
  }

  const hasStart = cursor !== null;

  return (
    <div className="flex items-stretch gap-3 rounded-md border-2 border-ink/20 bg-paper/90 p-2 shadow">
      <div className="flex flex-none flex-col justify-center gap-1">
        <button
          type="button"
          onClick={() => (playing ? onPause() : onPlay(cursor ?? 0))}
          title={
            hasStart
              ? "Rejouer à partir du souvenir sélectionné"
              : "Rejouer depuis le début (clique d'abord un souvenir pour choisir le départ)"
          }
          className="border-2 border-stamp bg-stamp px-2 py-1 font-type text-[10px] uppercase tracking-widest text-paper"
        >
          {playing ? "⏸ Pause" : hasStart ? "▶ Depuis ici" : "▶ Rejouer"}
        </button>
        {hasStart && !playing && (
          <button
            type="button"
            onClick={() => onPlay(0)}
            title="Rejouer depuis le tout début"
            className="border-2 border-stamp px-2 py-1 font-type text-[10px] uppercase tracking-widest text-stamp"
          >
            ⏮ Début
          </button>
        )}
        <button
          type="button"
          onClick={onShowAll}
          className="border-2 border-ink/50 px-2 py-1 font-type text-[10px] uppercase tracking-widest text-ink"
        >
          Tout voir
        </button>
      </div>

      <div className="min-w-0 flex-1 overflow-x-auto">
        <div className="relative flex w-max gap-2 pb-1">
          <div className="absolute left-0 right-0 top-14 border-t-2 border-dashed border-ink/30" />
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
                className={`relative flex w-28 flex-col items-center gap-1 px-1 transition ${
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
