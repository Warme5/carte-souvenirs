"use client";

import { useEffect, useRef, useState } from "react";
import { createMemory, updateMemory } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { uploadPhotos } from "@/lib/photos";
import { MEDIA_ACCEPT, isSupportedMedia, isVideo } from "@/lib/image";
import type { Memory, MemoryPhoto } from "@/lib/types";

type PickedFile = { file: File; url: string };

const COLORS = ["#e11d48", "#f97316", "#eab308", "#16a34a", "#0ea5e9", "#7c3aed"];
const MAX_PHOTOS = 16;

const inputClass =
  "w-full rounded-md border border-kraft/40 bg-ink/60 px-3 py-2 font-hand text-xl text-paper placeholder-paper/40 outline-none focus:border-kraft [color-scheme:dark]";

function countryName(code: string) {
  try {
    return new Intl.DisplayNames(["fr"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

export default function MemoryForm({
  mapId,
  mode,
  lat,
  lng,
  initial,
  onDone,
  onCancel,
}: {
  mapId: string;
  mode: "create" | "edit";
  lat: number;
  lng: number;
  initial?: Memory;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [place, setPlace] = useState(initial?.place_name ?? "");
  const [country, setCountry] = useState(initial?.country_code ?? "");
  const [kept, setKept] = useState<MemoryPhoto[]>(initial?.photos ?? []);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const filesRef = useRef<PickedFile[]>([]);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(
    () => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.url)),
    []
  );

  // Lieu (création) et pays (si absent) à partir des coordonnées
  useEffect(() => {
    const needPlace = mode === "create";
    const needCountry = !initial?.country_code;
    if (!needPlace && !needCountry) return;

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=fr&lat=${lat}&lon=${lng}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        const a = data.address ?? {};
        if (needCountry && a.country_code) {
          setCountry(String(a.country_code).toUpperCase());
        }
        if (needPlace) {
          const city =
            a.city ?? a.town ?? a.village ?? a.municipality ?? a.county ?? a.state ?? "";
          const label = [city, a.country].filter(Boolean).join(", ");
          if (label) setPlace((prev) => prev || label);
        }
      } catch {
        // hors-ligne ou annulé : on laisse le champ vide
      }
    })();
    return () => controller.abort();
  }, [lat, lng, mode, initial?.country_code]);

  function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const all = Array.from(e.target.files ?? []);
    e.target.value = "";

    // On accepte aussi les Live Photos, les vidéos et les formats HEIC (type parfois vide)
    const accepted = all.filter(isSupportedMedia);
    const room = Math.max(0, MAX_PHOTOS - kept.length - files.length);
    const added = accepted.slice(0, room);

    const notes: string[] = [];
    if (all.length > accepted.length) {
      notes.push(`${all.length - accepted.length} fichier(s) ignoré(s) : format non pris en charge.`);
    }
    if (accepted.length > added.length) {
      notes.push(`Limite de ${MAX_PHOTOS} photos atteinte : ${accepted.length - added.length} fichier(s) non ajouté(s).`);
    }
    setNotice(notes.length > 0 ? notes.join(" ") : null);

    setFiles((prev) => [
      ...prev,
      ...added.map((file) => ({ file, url: URL.createObjectURL(file) })),
    ]);
  }

  function removeNew(index: number) {
    URL.revokeObjectURL(files[index].url);
    setFiles(files.filter((_, i) => i !== index));
  }

  function removeKept(photo: MemoryPhoto) {
    setKept(kept.filter((p) => p.id !== photo.id));
    setRemovedIds([...removedIds, photo.id]);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const formData = new FormData(e.currentTarget);

    let memoryId: string;
    if (mode === "create") {
      const result = await createMemory(formData);
      if (result.error || !result.id) {
        setSaving(false);
        setError(result.error ?? "Erreur inconnue.");
        return;
      }
      memoryId = result.id;
    } else {
      const result = await updateMemory(formData);
      if (result.error) {
        setSaving(false);
        setError(result.error);
        return;
      }
      memoryId = initial!.id;
    }

    let failed = 0;
    if (files.length > 0) {
      failed = await uploadPhotos(
        createClient(),
        mapId,
        memoryId,
        files.map((f) => f.file),
        kept.length
      );
    }

    setSaving(false);
    onDone();
    if (failed > 0) {
      window.alert(
        `Le souvenir est enregistré, mais ${failed} photo(s) n'ont pas pu être envoyées.`
      );
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl">
          {mode === "create" ? "Nouveau souvenir" : "Modifier le souvenir"}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-kraft hover:text-paper"
          aria-label="Fermer"
        >
          ✕
        </button>
      </div>

      <input type="hidden" name="map_id" value={mapId} />
      <input type="hidden" name="memory_id" value={initial?.id ?? ""} />
      <input type="hidden" name="lat" value={lat.toFixed(6)} />
      <input type="hidden" name="lng" value={lng.toFixed(6)} />
      <input type="hidden" name="country_code" value={country} />
      {removedIds.map((id) => (
        <input key={id} type="hidden" name="removed_photo_ids" value={id} />
      ))}

      <input
        name="title"
        required
        maxLength={200}
        defaultValue={initial?.title ?? ""}
        placeholder="Titre"
        className={inputClass}
      />
      <textarea
        name="description"
        rows={4}
        defaultValue={initial?.description ?? ""}
        placeholder="Raconte ce souvenir…"
        className={inputClass}
      />
      <div className="space-y-1">
        <input
          name="place_name"
          maxLength={200}
          value={place}
          onChange={(e) => setPlace(e.target.value)}
          placeholder="Nom du lieu"
          className={inputClass}
        />
        {country && (
          <p className="font-type text-xs text-kraft">🌍 {countryName(country)}</p>
        )}
      </div>
      <div className="grid grid-cols-[3fr_2fr] gap-2">
        <input
          type="date"
          name="memory_date"
          required
          defaultValue={initial?.memory_date ?? new Date().toLocaleDateString("sv-SE")}
          className={inputClass}
        />
        <input
          type="time"
          name="memory_time"
          aria-label="Heure (facultative)"
          title="Heure (facultative) : sert à ordonner les souvenirs d'une même journée"
          defaultValue={initial ? (initial.memory_time ?? "") : new Date().toTimeString().slice(0, 5)}
          className={inputClass}
        />
      </div>

      <div className="space-y-2">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-kraft/60 px-3 py-3 font-type text-xs uppercase tracking-widest text-kraft hover:border-kraft hover:text-paper">
          📷 Ajouter des photos ({kept.length + files.length}/{MAX_PHOTOS})
          <input
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            onChange={handleFiles}
            className="sr-only"
          />
        </label>
        <p className="font-type text-[10px] text-kraft/80">
          Photos, Live Photos et vidéos : tout est converti en photo fixe.
        </p>
        {notice && <p className="font-type text-xs text-[#e8806a]">{notice}</p>}
        {(kept.length > 0 || files.length > 0) && (
          <div className="grid grid-cols-4 gap-2">
            {kept.map((p) => (
              <div key={p.id} className="relative bg-[#fffdf6] p-1 pb-2 shadow">
                <img src={p.url} alt="" className="aspect-square w-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeKept(p)}
                  aria-label="Retirer la photo"
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stamp text-xs text-paper"
                >
                  ✕
                </button>
              </div>
            ))}
            {files.map((f, i) => (
              <div key={f.url} className="relative bg-[#fffdf6] p-1 pb-2 shadow">
                <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden bg-ink/10 text-2xl">
                  <span aria-hidden="true">{isVideo(f.file) ? "🎞️" : "📷"}</span>
                  {!isVideo(f.file) && (
                    <img
                      src={f.url}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                      onError={(ev) => {
                        ev.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeNew(i)}
                  aria-label="Retirer la photo"
                  className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-stamp text-xs text-paper"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        {COLORS.map((c, i) => (
          <label key={c} className="cursor-pointer">
            <input
              type="radio"
              name="marker_color"
              value={c}
              defaultChecked={
                initial ? initial.marker_color.toLowerCase() === c : i === 0
              }
              className="peer sr-only"
            />
            <span
              className="block h-7 w-7 rounded-full border-2 border-transparent peer-checked:border-paper"
              style={{ background: c }}
            />
          </label>
        ))}
      </div>

      {error && <p className="font-type text-sm text-[#e8806a]">{error}</p>}

      <button
        type="submit"
        disabled={saving}
        className="w-full rounded-md bg-stamp py-2 font-type text-sm uppercase tracking-widest text-paper disabled:opacity-50"
      >
        {saving
          ? "Enregistrement…"
          : mode === "create"
            ? "Coller dans le carnet"
            : "Enregistrer les changements"}
      </button>
    </form>
  );
}
