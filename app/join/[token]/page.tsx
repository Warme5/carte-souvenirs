import Link from "next/link";
import { joinMap } from "@/app/actions";

export const instant = false;

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { token } = await params;
  const { error } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form
        action={joinMap.bind(null, token)}
        className="w-full max-w-sm space-y-4 text-center"
      >
        <h1 className="text-2xl font-semibold">
          Tu as été invité(e) sur une carte
        </h1>
        {error && (
          <p className="text-sm text-red-600">Invitation invalide ou expirée.</p>
        )}
        <button className="w-full rounded-lg bg-neutral-900 py-2 text-white">
          Rejoindre la carte
        </button>
        <Link href="/" className="block text-sm text-neutral-600 underline">
          Retour à mes cartes
        </Link>
      </form>
    </main>
  );
}
