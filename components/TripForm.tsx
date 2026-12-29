"use client";

import { useEffect, useRef, useState } from "react";
import { createTrip, updateTrip } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { uploadPhotos } from "@/lib/photos";
import { MEDIA_ACCEPT, isSupportedMedia, isVideo } from "@/lib/image";
import { TRIP_MODES, type LngLat, type Trip, type TripMode } from "@/lib/trips";

type PickedFile = { file: File; url: string };

const MAX_PHOTOS = 16;

const inputClass =
  "w-full rounded-md border border-kraft/40 bg-ink/60 px-3 py-2 font-hand text-xl text-paper placeholder-paper/40 outline-none focus:border-kraft [color-scheme:dark]";

export default function TripForm({
  mapId,
  points,
  mode,
  initial,
  onModeChange,
  onUndo,
  onClear,
  onCancel,
  onDone,
}: {
  mapId: string;
  points: LngLat[];
  mode: TripMode;
  initial?: Trip;
  onModeChange: (mode: TripMode) => void;
  onUndo: () => void;
  onClear: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const editing = !!initial;
  const [kept, setKept] = useState<Trip["photos"]>(initial?.photos ?? []);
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

  function removeKept(photo: Trip["photos"][number]) {
    setKept(kept.filter((p) => p.id !== photo.id));
    setRemovedIds([...removedIds, photo.id]);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (points.length < 2) {
      setError("Place au moins deux points sur la carte : départ et arrivée.");
      return;
    }
    setSaving(true);
    setError(null);

    const formData = new FormData(e.currentTarget);
    formData.set("points", JSON.stringify(points));
    formData.set("mode", mode);

    let tripId: string;
    if (editing) {
      const result = await updateTrip(formData);
      if (result.error) {
        setSaving(false);
        setError(result.error);
        return;
      }
      tripId = initial!.id;
    } else {
      const result = await createTrip(formData);
      if (result.error || !result.id) {
        setSaving(false);
        setError(result.error ?? "Erreur inconnue.");
        return;
      }
      tripId = result.id;
    }

    let failed = 0;
    if (files.length > 0) {
      failed = await uploadPhotos(
        createClient(),
        mapId,
        tripId,
        files.map((f) => f.file),
        kept.length,
        "trip"
      );
    }

    setSaving(false);
    onDone();
    if (failed > 0) {
      window.alert(
        `Le trajet est enregistré, mais ${failed} photo(s) n'ont pas pu être envoyées.`
      );
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl">{editing ? "Modifier le trajet" : "Nouveau trajet"}</h2>
        <button
          type="button"
          onClick={onCancel}
          className="text-kraft hover:text-paper"
          aria-label="Fermer"
        >
          ✕
        </button>
      </div>

      <p className="font-type text-xs text-kraft">
        Clique sur la carte pour ajouter des points (12 maximum). Glisse un point pour le
        déplacer. Le trait se courbe tout seul.
      </p>

      <input type="hidden" name="map_id" value={mapId} />
      <input type="hidden" name="trip_id" value={initial?.id ?? ""} />
      {removedIds.map((id) => (
        <input key={id} type="hidden" name="removed_photo_ids" value={id} />
      ))}

      <div className="grid grid-cols-5 gap-1">
        {(Object.entries(TRIP_MODES) as [TripMode, (typeof TRIP_MODES)[TripMode]][]).map(
          ([key, m]) => (
            <button
              key={key}
              type="button"
              onClick={() => onModeChange(key)}
              className={`flex flex-col items-center rounded-md border px-1 py-2 font-type text-[10px] uppercase tracking-wider ${
                mode === key
                  ? "border-paper bg-paper text-ink"
                  : "border-kraft/40 text-kraft hover:border-kraft"
              }`}
            >
              <span className="text-xl">{m.emoji}</span>
              {m.label}
            </button>
          )
        )}
      </div>

      <input
        name="title"
        required
        maxLength={200}
        defaultValue={initial?.title ?? ""}
        placeholder="Titre (ex. Paris → Lisbonne)"
        className={inputClass}
      />
      <textarea
        name="description"
        rows={3}
        defaultValue={initial?.description ?? ""}
        placeholder="Un mot sur ce voyage…"
        className={inputClass}
      />
      <input
        type="date"
        name="trip_date"
        required
        defaultValue={initial?.trip_date ?? new Date().toLocaleDateString("sv-SE")}
        className={inputClass}
      />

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

      <div className="flex items-center justify-between font-type text-xs text-kraft">
        <span>
          {points.length} point{points.length > 1 ? "s" : ""} placé
          {points.length > 1 ? "s" : ""}
        </span>
        <span className="flex gap-3">
          <button
            type="button"
            onClick={onUndo}
            disabled={points.length === 0}
            className="uppercase tracking-widest underline disabled:opacity-40"
          >
            ↶ Annuler le dernier
          </button>
          <button
            type="button"
            onClick={onClear}
            disabled={points.length === 0}
            className="uppercase tracking-widest underline disabled:opacity-40"
          >
            Tout effacer
          </button>
        </span>
      </div>

      {error && <p className="font-type text-sm text-[#e8806a]">{error}</p>}

      <button
        type="submit"
        disabled={saving || points.length < 2}
        className="w-full rounded-md bg-stamp py-2 font-type text-sm uppercase tracking-widest text-paper disabled:opacity-50"
      >
        {saving
          ? "Enregistrement…"
          : editing
            ? "Enregistrer les changements"
            : "Coller dans le carnet"}
      </button>
    </form>
  );
}
