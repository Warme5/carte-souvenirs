import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createInvitation } from "@/app/actions";
import CopyInviteLink from "@/components/CopyInviteLink";
import MemoryMap from "@/components/MemoryMap";
import { cleanPoints, isTripMode } from "@/lib/trips";
import { signGetUrls } from "@/lib/storage";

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

export default async function MapPage({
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

  const { data: members } = await supabase
    .from("map_members")
    .select("user_id, role, profiles(display_name)")
    .eq("map_id", id);

  const { data: memories } = await supabase
    .from("memories")
    .select(
      "id, author_id, title, description, memory_date, memory_time, lat, lng, place_name, country_code, marker_color, profiles(display_name), memory_photos(id, storage_path, position)"
    )
    .eq("map_id", id)
    .order("memory_date", { ascending: false });

  const { data: trips } = await supabase
    .from("trips")
    .select(
      "id, author_id, mode, title, description, trip_date, points, profiles(display_name), trip_photos(id, storage_path, position)"
    )
    .eq("map_id", id)
    .order("trip_date", { ascending: true });

  // URLs temporaires (1 h) pour afficher les photos privées (souvenirs et trajets)
  const photoPaths: string[] = [
    ...(memories ?? []).flatMap((m) =>
      (m.memory_photos ?? []).map((p: { storage_path: string }) => p.storage_path)
    ),
    ...(trips ?? []).flatMap((t) =>
      (t.trip_photos ?? []).map((p: { storage_path: string }) => p.storage_path)
    ),
  ];
  // Seules les photos rangées sous l'identifiant de CETTE carte sont signées
  const urlByPath = await signGetUrls(photoPaths.filter((p) => p.startsWith(`${id}/`)));

  const memoryList = (memories ?? []).map((m) => ({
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

  const tripList = (trips ?? [])
    .map((t) => ({
      id: t.id,
      author_id: t.author_id,
      author_name: nameOf(t.profiles) ?? "Quelqu'un",
      mode: t.mode,
      title: t.title,
      description: t.description,
      trip_date: t.trip_date,
      points: cleanPoints(t.points),
      photos: [...(t.trip_photos ?? [])]
        .sort(
          (a: { position: number }, b: { position: number }) =>
            a.position - b.position
        )
        .map((p: { id: string; storage_path: string }) => ({
          id: p.id,
          url: urlByPath[p.storage_path],
        }))
        .filter((p: { url: string }) => p.url),
    }))
    .filter((t) => isTripMode(t.mode) && t.points.length >= 2);

  const isOwner = members?.some(
    (m) => m.user_id === user.id && m.role === "owner"
  );

  const me = members?.find((m) => m.user_id === user.id);
  const currentUser = {
    id: user.id,
    name: nameOf(me?.profiles) ?? "Moi",
  };

  const { data: invitations } = isOwner
    ? await supabase
        .from("invitations")
        .select("id, token, expires_at, uses, max_uses")
        .eq("map_id", id)
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false })
    : { data: [] };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 p-2 sm:space-y-8 sm:p-6">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:block sm:space-y-1">
        <Link href="/" className="text-sm text-neutral-600 underline">
          ← Mes cartes
        </Link>
        <h1 className="text-3xl sm:text-5xl">{map.name}</h1>
        <Link
          href={`/maps/${id}/journal`}
          className="inline-block border-2 border-ink/70 bg-paper px-3 py-1 font-type text-xs uppercase tracking-widest text-ink shadow hover:bg-ink hover:text-paper"
        >
          📖 Mode journal
        </Link>
      </header>

      <MemoryMap
        mapId={id}
        title={map.name}
        memories={memoryList}
        trips={tripList}
        currentUser={currentUser}
        isOwner={!!isOwner}
      />

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Membres ({members?.length ?? 0})</h2>
        <ul className="space-y-1">
          {members?.map((m) => (
            <li key={m.user_id}>
              {nameOf(m.profiles)}
              {m.role === "owner" && (
                <span className="ml-2 text-xs text-neutral-500">propriétaire</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isOwner && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Inviter des personnes</h2>
          <form action={createInvitation.bind(null, id)}>
            <button className="rounded-lg bg-neutral-900 px-4 py-2 text-white">
              Générer un lien d'invitation
            </button>
          </form>
          <ul className="space-y-3">
            {invitations?.map((inv) => (
              <li key={inv.id} className="space-y-1">
                <CopyInviteLink token={inv.token} />
                <p className="text-xs text-neutral-500">
                  Expire le{" "}
                  {new Date(inv.expires_at).toLocaleDateString("fr-FR")} ·{" "}
                  {inv.uses}/{inv.max_uses ?? "∞"} utilisations
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
