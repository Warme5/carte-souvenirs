import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signGetUrls } from "@/lib/storage";
import JournalView from "@/components/JournalView";
import type { Memory } from "@/lib/types";

export const instant = false;

// Supabase renvoie un objet, mais ses types le décrivent parfois comme une liste
type ProfileRef =
  | { display_name: string }
  | { display_name: string }[]
  | null
  | undefined;

function nameOf(p: ProfileRef): string | undefined {
  return Array.isArray(p) ? p[0]?.display_name : p?.display_name;
}

export default async function JournalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();

  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: map } = await supabase
    .from("maps")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  if (!map) notFound();

  const { data: memories } = await supabase
    .from("memories")
    .select(
      "id, author_id, title, description, memory_date, memory_time, lat, lng, place_name, country_code, marker_color, profiles(display_name), memory_photos(id, storage_path, position)"
    )
    .eq("map_id", id)
    .order("memory_date", { ascending: true });

  // Seules les photos rangées sous l'identifiant de CETTE carte sont signées
  const photoPaths: string[] = (memories ?? []).flatMap((m) =>
    (m.memory_photos ?? []).map((p: { storage_path: string }) => p.storage_path)
  );
  const urlByPath = await signGetUrls(photoPaths.filter((p) => p.startsWith(`${id}/`)));

  const list: Memory[] = (memories ?? []).map((m) => ({
    id: m.id,
    author_id: m.author_id,
    title: m.title,
    description: m.description,
    memory_date: m.memory_date,
    memory_time: m.memory_time ? String(m.memory_time).slice(0, 5) : null,
    lat: m.lat,
    lng: m.lng,
    place_name: m.place_name,
    country_code: m.country_code,
    marker_color: m.marker_color,
    author_name: nameOf(m.profiles) ?? "Quelqu'un",
    photos: [...(m.memory_photos ?? [])]
      .sort(
        (a: { position: number }, b: { position: number }) =>
          a.position - b.position
      )
      .map((p: { id: string; storage_path: string }) => ({
        id: p.id,
        url: urlByPath[p.storage_path],
      }))
      .filter((p: { url: string }) => p.url),
  }));

  // Ordre du journal : par date, puis par heure
  const at = (m: Memory) => `${m.memory_date}T${m.memory_time ?? "00:00"}`;
  list.sort((a, b) => at(a).localeCompare(at(b)));

  return <JournalView mapId={id} title={map.name} memories={list} />;
}
