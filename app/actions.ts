"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { cleanPoints, isTripMode } from "@/lib/trips";

export async function createMap(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("maps")
    .insert({ name, created_by: user.id })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  redirect(`/maps/${data.id}`);
}

export async function createInvitation(mapId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("invitations")
    .insert({ map_id: mapId, created_by: user.id, max_uses: 10 });

  if (error) throw new Error(error.message);
  revalidatePath(`/maps/${mapId}`);
}

export async function joinMap(token: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_invitation", {
    p_token: token,
  });

  if (error || !data) redirect(`/join/${encodeURIComponent(token)}?error=1`);
  redirect(`/maps/${data}`);
}

export async function createMemory(
  formData: FormData
): Promise<{ error?: string; id?: string }> {
  const mapId = String(formData.get("map_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const placeName = String(formData.get("place_name") ?? "").trim();
  const memoryDate = String(formData.get("memory_date") ?? "");
  const markerColor = String(formData.get("marker_color") ?? "#e11d48");
  const lat = Number(formData.get("lat"));
  const lng = Number(formData.get("lng"));
  const rawCountry = String(formData.get("country_code") ?? "").toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;

  if (!mapId || !title || !memoryDate || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { error: "Certains champs sont manquants ou invalides." };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(markerColor)) {
    return { error: "Couleur invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("memories")
    .insert({
      map_id: mapId,
      author_id: user.id,
      title,
      description: description || null,
      place_name: placeName || null,
      memory_date: memoryDate,
      lat,
      lng,
      marker_color: markerColor,
      country_code: countryCode,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { id: data.id };
}

export async function updateMemory(
  formData: FormData
): Promise<{ error?: string }> {
  const memoryId = String(formData.get("memory_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const placeName = String(formData.get("place_name") ?? "").trim();
  const memoryDate = String(formData.get("memory_date") ?? "");
  const markerColor = String(formData.get("marker_color") ?? "#e11d48");
  const rawCountry = String(formData.get("country_code") ?? "").toUpperCase();
  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : null;
  const removedIds = formData.getAll("removed_photo_ids").map(String);

  if (!memoryId || !title || !memoryDate) {
    return { error: "Certains champs sont manquants ou invalides." };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(markerColor)) {
    return { error: "Couleur invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: updated, error } = await supabase
    .from("memories")
    .update({
      title,
      description: description || null,
      place_name: placeName || null,
      memory_date: memoryDate,
      marker_color: markerColor,
      country_code: countryCode,
    })
    .eq("id", memoryId)
    .select("id");

  if (error) return { error: error.message };
  if (!updated || updated.length === 0) {
    return { error: "Tu ne peux modifier que tes propres souvenirs." };
  }

  if (removedIds.length > 0) {
    const { data: rows } = await supabase
      .from("memory_photos")
      .select("id, storage_path")
      .eq("memory_id", memoryId)
      .in("id", removedIds);

    if (rows && rows.length > 0) {
      await supabase
        .from("memory_photos")
        .delete()
        .eq("memory_id", memoryId)
        .in("id", rows.map((r: { id: string }) => r.id));
      await supabase.storage
        .from("memories")
        .remove(rows.map((r: { storage_path: string }) => r.storage_path));
    }
  }

  return {};
}

export async function deleteMemory(
  memoryId: string
): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // On note les fichiers avant de supprimer le souvenir
  const { data: photos } = await supabase
    .from("memory_photos")
    .select("storage_path")
    .eq("memory_id", memoryId);

  const { data: deleted, error } = await supabase
    .from("memories")
    .delete()
    .eq("id", memoryId)
    .select("id");

  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) {
    return { error: "Tu n'as pas le droit de supprimer ce souvenir." };
  }

  const paths = (photos ?? []).map(
    (p: { storage_path: string }) => p.storage_path
  );
  if (paths.length > 0) {
    await supabase.storage.from("memories").remove(paths);
  }

  return {};
}

export async function createTrip(
  formData: FormData
): Promise<{ error?: string }> {
  const mapId = String(formData.get("map_id") ?? "");
  const mode = String(formData.get("mode") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const tripDate = String(formData.get("trip_date") ?? "");

  let parsed: unknown;
  try {
    parsed = JSON.parse(String(formData.get("points") ?? "[]"));
  } catch {
    return { error: "Tracé invalide." };
  }
  const points = cleanPoints(parsed);

  if (!mapId || !title || !tripDate || !isTripMode(mode)) {
    return { error: "Certains champs sont manquants ou invalides." };
  }
  if (!Array.isArray(parsed) || points.length < 2 || points.length !== parsed.length) {
    return { error: "Le tracé doit contenir entre 2 et 12 points valides." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("trips").insert({
    map_id: mapId,
    author_id: user.id,
    mode,
    title,
    description: description || null,
    trip_date: tripDate,
    points,
  });

  if (error) return { error: error.message };
  return {};
}

export async function deleteTrip(tripId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: deleted, error } = await supabase
    .from("trips")
    .delete()
    .eq("id", tripId)
    .select("id");

  if (error) return { error: error.message };
  if (!deleted || deleted.length === 0) {
    return { error: "Tu n'as pas le droit de supprimer ce trajet." };
  }
  return {};
}
