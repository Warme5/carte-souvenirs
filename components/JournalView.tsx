"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import JournalMap from "@/components/JournalMap";
import type { Memory } from "@/lib/types";

// Marge rouge de cahier, à gauche de chaque page
const PAGE_STYLE = {
  backgroundImage:
    "linear-gradient(90deg, transparent 1.9rem, rgba(181,69,47,0.3) 1.9rem, rgba(181,69,47,0.3) calc(1.9rem + 1px), transparent calc(1.9rem + 1px))",
} as const;

function longDate(m: Memory) {
  const d = new Date(m.memory_date + "T00:00:00").toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return m.memory_time ? `${d} · ${m.memory_time}` : d;
}

// Mode journal : les souvenirs défilent page par page (une page-titre par année),
// et la carte suit celui qui est au centre de l'écran.
export default function JournalView({
  mapId,
  title,
  memories,
}: {
  mapId: string;
  title: string;
  memories: Memory[];
}) {
  const [activeId, setActiveId] = useState<string | null>(memories[0]?.id ?? null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const entryRefs = useRef<Map<string, HTMLElement>>(new Map());

  const years = useMemo(() => {
    const byYear = new Map<string, Memory[]>();
    for (const m of memories) {
      const y = m.memory_date.slice(0, 4);
      const list = byYear.get(y) ?? [];
      list.push(m);
      byYear.set(y, list);
    }
    return Array.from(byYear.entries());
  }, [memories]);

  // Le souvenir qui croise le milieu de la zone de lecture devient le souvenir actif
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            setActiveId((e.target as HTMLElement).dataset.id ?? null);
          }
        }
      },
      { root: pane, rootMargin: "-42% 0px -42% 0px", threshold: 0 }
    );
    const els = Array.from(entryRefs.current.values());
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [memories]);

  function scrollToEntry(id: string) {
    entryRefs.current.get(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function jumpToYear(year: string) {
    document.getElementById(`year-${year}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="flex h-svh flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink/20 bg-paper/95 px-4 py-2">
        <div className="flex items-baseline gap-3">
          <h1 className="text-3xl">{title}</h1>
          <span className="font-type text-xs uppercase tracking-widest text-ink/60">Journal</span>
        </div>
        <nav className="flex flex-wrap items-center gap-2">
          {years.map(([y]) => (
            <button
              key={y}
              type="button"
              onClick={() => jumpToYear(y)}
              className="border border-ink/40 px-2 py-0.5 font-type text-xs text-ink hover:bg-ink hover:text-paper"
            >
              {y}
            </button>
          ))}
          <Link
            href={`/maps/${mapId}`}
            className="border-2 border-ink bg-ink px-3 py-1 font-type text-xs uppercase tracking-widest text-paper"
          >
            🗺 Mode carte
          </Link>
        </nav>
      </header>

      {memories.length === 0 ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="font-hand text-3xl text-ink/70">Ton journal est encore vide…</p>
          <Link
            href={`/maps/${mapId}`}
            className="border-2 border-ink px-4 py-2 font-type text-xs uppercase tracking-widest text-ink"
          >
            Ajouter un premier souvenir sur la carte
          </Link>
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col lg:flex-row-reverse">
          <div className="h-[38svh] shrink-0 border-b-2 border-ink/20 lg:h-auto lg:w-[55%] lg:border-b-0 lg:border-l-2">
            <JournalMap memories={memories} activeId={activeId} onSelect={scrollToEntry} />
          </div>

          <div
            ref={paneRef}
            className="min-h-0 flex-1 snap-y snap-proximity overflow-y-auto scroll-smooth px-3 py-4 lg:w-[45%] lg:flex-none"
          >
            {years.map(([year, list], yi) => (
              <section
                key={year}
                id={`year-${year}`}
                className="mx-auto mb-10 max-w-xl rounded-sm bg-[#fbf4de] shadow-[0_10px_30px_rgba(58,46,40,0.25)] ring-1 ring-ink/15"
                style={PAGE_STYLE}
              >
                {/* Page de titre de l'année */}
                <div className="flex min-h-[55svh] snap-start flex-col items-center justify-center px-6 py-10 text-center">
                  <p className="font-type text-xs uppercase tracking-[0.4em] text-ink/60">
                    Carnet de voyage
                  </p>
                  <h2 className="mt-2 text-8xl leading-none text-ink">{year}</h2>
                  <p className="mt-3 font-hand text-2xl text-ink/70">
                    {list.length} souvenir{list.length > 1 ? "s" : ""}
                  </p>
                  <p className="mt-8 animate-bounce text-ink/50" aria-hidden="true">
                    ↓
                  </p>
                </div>

                {list.map((m) => {
                  const active = m.id === activeId;
                  return (
                    <article
                      key={m.id}
                      data-id={m.id}
                      ref={(el) => {
                        if (el) entryRefs.current.set(m.id, el);
                        else entryRefs.current.delete(m.id);
                      }}
                      onClick={() => setActiveId(m.id)}
                      className={`cursor-pointer snap-center space-y-3 py-8 pl-12 pr-6 transition-opacity duration-300 ${
                        active ? "opacity-100" : "opacity-60"
                      }`}
                    >
                      <p className="inline-block -rotate-2 border-2 border-stamp px-2 py-0.5 font-type text-xs uppercase tracking-widest text-stamp">
                        {longDate(m)}
                      </p>
                      {m.place_name && (
                        <p className="font-type text-xs text-ink/70">📍 {m.place_name}</p>
                      )}
                      <h3 className="text-5xl leading-none text-ink">{m.title}</h3>

                      {m.photos.length > 0 && (
                        <div className="grid grid-cols-2 gap-3 pt-1">
                          {m.photos.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightbox(p.url);
                              }}
                              className="bg-[#fffdf6] p-1.5 pb-5 shadow-lg odd:-rotate-2 even:rotate-2"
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

                      {m.description && (
                        <p className="whitespace-pre-wrap font-hand text-2xl leading-snug text-ink/90">
                          {m.description}
                        </p>
                      )}
                      <p className="font-type text-[10px] uppercase tracking-widest text-ink/50">
                        Ajouté par {m.author_name}
                      </p>
                    </article>
                  );
                })}

                <p className="pb-4 text-center font-type text-xs text-ink/40">— {yi + 1} —</p>
              </section>
            ))}
          </div>
        </main>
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
  );
}
