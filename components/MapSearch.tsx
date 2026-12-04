"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Memory } from "@/lib/types";

export type PlaceResult = {
  lat: number;
  lng: number;
  label: string;
  bbox?: [number, number, number, number]; // ouest, sud, est, nord
};

const norm = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type NominatimItem = {
  display_name: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string]; // sud, nord, ouest, est
};

// Barre de recherche : souvenirs de la carte (en direct) + lieux du monde (sur validation,
// pour respecter les règles du service public Nominatim qui interdit l'autocomplétion).
export default function MapSearch({
  memories,
  onPickMemory,
  onPickPlace,
}: {
  memories: Memory[];
  onPickMemory: (id: string) => void;
  onPickPlace: (place: PlaceResult) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState<PlaceResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const term = q.trim();

  const matches = useMemo(() => {
    if (term.length < 2) return [];
    const n = norm(term);
    return memories
      .filter((m) =>
        norm([m.title, m.place_name ?? "", m.description ?? "", m.author_name].join(" ")).includes(n)
      )
      .slice(0, 4);
  }, [memories, term]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  async function searchWorld() {
    if (term.length < 3) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setFailed(false);
    setOpen(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=fr&q=${encodeURIComponent(term)}`,
        { signal: controller.signal }
      );
      if (!res.ok) throw new Error("recherche");
      const data: NominatimItem[] = await res.json();
      setPlaces(
        data.map((d) => ({
          lat: Number(d.lat),
          lng: Number(d.lon),
          label: d.display_name,
          bbox: d.boundingbox
            ? [
                Number(d.boundingbox[2]),
                Number(d.boundingbox[0]),
                Number(d.boundingbox[3]),
                Number(d.boundingbox[1]),
              ]
            : undefined,
        }))
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setPlaces([]);
      setFailed(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function pickPlace(p: PlaceResult) {
    onPickPlace(p);
    setOpen(false);
  }

  function pickMemory(id: string) {
    onPickMemory(id);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (matches.length > 0 && places === null) pickMemory(matches[0].id);
    else if (places && places.length > 0) pickPlace(places[0]);
    else void searchWorld();
  }

  return (
    <div ref={boxRef} className="relative">
      <div className="flex items-center gap-2 border-2 border-ink/60 bg-paper/95 px-2 py-1 shadow">
        <button
          type="button"
          onClick={() => void searchWorld()}
          aria-label="Chercher dans le monde"
          className="text-base leading-none"
        >
          🔍
        </button>
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPlaces(null);
            setFailed(false);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Un lieu ou un souvenir…"
          className="min-w-0 flex-1 bg-transparent font-hand text-xl text-ink outline-none placeholder:text-ink/50"
        />
        {q && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              setPlaces(null);
              setOpen(false);
            }}
            aria-label="Effacer"
            className="text-ink/60"
          >
            ✕
          </button>
        )}
      </div>

      {open && term.length >= 2 && (
        <div className="absolute left-0 right-0 top-full mt-1 max-h-80 overflow-y-auto border-2 border-ink/60 bg-paper shadow-xl">
          {matches.length > 0 && (
            <div>
              <p className="px-3 pt-2 font-type text-[10px] uppercase tracking-widest text-ink/60">
                Dans ton carnet
              </p>
              {matches.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => pickMemory(m.id)}
                  className="block w-full px-3 py-1.5 text-left hover:bg-ink/10"
                >
                  <span className="block font-hand text-xl leading-tight text-ink">{m.title}</span>
                  <span className="block truncate font-type text-[10px] text-ink/60">
                    {m.memory_date}
                    {m.memory_time ? ` · ${m.memory_time}` : ""}
                    {m.place_name ? ` · ${m.place_name}` : ""}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-ink/20">
            <p className="px-3 pt-2 font-type text-[10px] uppercase tracking-widest text-ink/60">
              Lieux dans le monde
            </p>
            {places === null && !loading && (
              <button
                type="button"
                onClick={() => void searchWorld()}
                disabled={term.length < 3}
                className="block w-full px-3 py-2 text-left font-type text-xs text-ink hover:bg-ink/10 disabled:opacity-50"
              >
                🌍 Chercher « {term} » (Entrée)
              </button>
            )}
            {loading && <p className="px-3 py-2 font-type text-xs text-ink/70">Recherche…</p>}
            {failed && (
              <p className="px-3 py-2 font-type text-xs text-stamp">
                Recherche indisponible pour le moment. Réessaie dans un instant.
              </p>
            )}
            {places && places.length === 0 && !failed && (
              <p className="px-3 py-2 font-type text-xs text-ink/70">Aucun lieu trouvé.</p>
            )}
            {places?.map((p, i) => {
              const [first, ...rest] = p.label.split(",");
              return (
                <button
                  key={`${p.lat},${p.lng},${i}`}
                  type="button"
                  onClick={() => pickPlace(p)}
                  className="block w-full px-3 py-1.5 text-left hover:bg-ink/10"
                >
                  <span className="block font-hand text-xl leading-tight text-ink">{first}</span>
                  <span className="block truncate font-type text-[10px] text-ink/60">
                    {rest.join(",").trim()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
