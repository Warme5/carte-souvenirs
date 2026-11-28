import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createMap } from "@/app/actions";
import SignOutButton from "@/components/SignOutButton";

export const instant = false;

export default async function Home() {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user!.id)
    .single();

  const { data: maps } = await supabase
    .from("maps")
    .select("id, name")
    .order("created_at", { ascending: false });

  return (
    <main className="mx-auto max-w-xl space-y-8 p-6">
      <header className="flex items-center justify-between">
        <p className="text-xl">Bienvenue {profile?.display_name} 👋</p>
        <SignOutButton />
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Mes cartes</h2>
        {maps?.length ? (
          <ul className="space-y-2">
            {maps.map((m) => (
              <li key={m.id}>
                <Link
                  href={`/maps/${m.id}`}
                  className="block rounded-lg border px-4 py-3 hover:bg-neutral-50"
                >
                  {m.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-neutral-600">Tu n'as pas encore de carte.</p>
        )}
      </section>

      <section>
        <form action={createMap} className="flex gap-2">
          <input
            name="name"
            required
            maxLength={100}
            placeholder="Nom de la nouvelle carte"
            className="flex-1 rounded-lg border px-3 py-2"
          />
          <button className="rounded-lg bg-neutral-900 px-4 py-2 text-white">
            Créer
          </button>
        </form>
      </section>
    </main>
  );
}
