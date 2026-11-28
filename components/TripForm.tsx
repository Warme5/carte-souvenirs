"use client";

import { useState } from "react";
import { createTrip } from "@/app/actions";
import { TRIP_MODES, type LngLat, type TripMode } from "@/lib/trips";

const inputClass =
  "w-full rounded-md border border-kraft/40 bg-ink/60 px-3 py-2 font-hand text-xl text-paper placeholder-paper/40 outline-none focus:border-kraft [color-scheme:dark]";

export default function TripForm({
  mapId,
  points,
  mode,
  onModeChange,
  onUndo,
  onCancel,
  onDone,
}: {
  mapId: string;
  points: LngLat[];
  mode: TripMode;
  onModeChange: (mode: TripMode) => void;
  onUndo: () => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    const result = await createTrip(formData);
    setSaving(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-3xl">Nouveau trajet</h2>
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
        Clique sur la carte : départ, étapes éventuelles, arrivée (12 points maximum).
        Le trait se courbe tout seul.
      </p>

      <input type="hidden" name="map_id" value={mapId} />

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
        placeholder="Titre (ex. Paris → Lisbonne)"
        className={inputClass}
      />
      <textarea
        name="description"
        rows={3}
        placeholder="Un mot sur ce voyage…"
        className={inputClass}
      />
      <input
        type="date"
        name="trip_date"
        required
        defaultValue={new Date().toLocaleDateString("sv-SE")}
        className={inputClass}
      />

      <div className="flex items-center justify-between font-type text-xs text-kraft">
        <span>
          {points.length} point{points.length > 1 ? "s" : ""} placé
          {points.length > 1 ? "s" : ""}
        </span>
        <button
          type="button"
          onClick={onUndo}
          disabled={points.length === 0}
          className="uppercase tracking-widest underline disabled:opacity-40"
        >
          ↶ Annuler le dernier
        </button>
      </div>

      {error && <p className="font-type text-sm text-[#e8806a]">{error}</p>}

      <button
        type="submit"
        disabled={saving || points.length < 2}
        className="w-full rounded-md bg-stamp py-2 font-type text-sm uppercase tracking-widest text-paper disabled:opacity-50"
      >
        {saving ? "Enregistrement…" : "Coller dans le carnet"}
      </button>
    </form>
  );
}
