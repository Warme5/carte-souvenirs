"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Mode = "login" | "signup" | "forgot";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Lien de réinitialisation expiré ou déjà utilisé
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("error") === "lien") {
      setError("Ce lien n'est plus valide ou a déjà été utilisé. Demande-en un nouveau.");
      setMode("forgot");
    }
  }, []);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setInfo(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    const supabase = createClient();

    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      });
      setLoading(false);
      if (error) {
        setError(error.message);
        return;
      }
      // Même message que l'adresse existe ou non : on ne révèle pas qui a un compte
      setInfo(
        "Si un compte existe avec cette adresse, un e-mail avec un lien vient d'être envoyé. Pense à regarder tes courriers indésirables."
      );
      return;
    }

    const { error } =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: { data: { display_name: name } },
          });

    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }

    const next = new URLSearchParams(window.location.search).get("next");
    const target =
      next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    router.push(target);
    router.refresh();
  }

  const inputClass =
    "w-full rounded-lg border border-neutral-300 px-3 py-2 outline-none focus:border-neutral-900";

  const title =
    mode === "login"
      ? "Connexion"
      : mode === "signup"
        ? "Créer un compte"
        : "Mot de passe oublié";

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-semibold">{title}</h1>

        {mode === "forgot" && (
          <p className="text-sm text-neutral-600">
            Entre l'adresse e-mail de ton compte : on t'envoie un lien pour choisir un
            nouveau mot de passe.
          </p>
        )}

        {mode === "signup" && (
          <input
            className={inputClass}
            placeholder="Ton prénom ou pseudo"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <input
          className={inputClass}
          type="email"
          placeholder="E-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        {mode !== "forgot" && (
          <input
            className={inputClass}
            type="password"
            placeholder="Mot de passe (6 caractères minimum)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
        )}

        {mode === "login" && (
          <button
            type="button"
            onClick={() => switchMode("forgot")}
            className="text-sm text-neutral-600 underline"
          >
            Mot de passe oublié ?
          </button>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {info && <p className="text-sm text-green-700">{info}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-neutral-900 py-2 text-white disabled:opacity-50"
        >
          {loading
            ? "…"
            : mode === "login"
              ? "Se connecter"
              : mode === "signup"
                ? "S'inscrire"
                : "Envoyer le lien"}
        </button>

        {mode === "forgot" ? (
          <button
            type="button"
            onClick={() => switchMode("login")}
            className="w-full text-sm text-neutral-600 underline"
          >
            ← Retour à la connexion
          </button>
        ) : (
          <button
            type="button"
            onClick={() => switchMode(mode === "login" ? "signup" : "login")}
            className="w-full text-sm text-neutral-600 underline"
          >
            {mode === "login"
              ? "Pas encore de compte ? S'inscrire"
              : "Déjà un compte ? Se connecter"}
          </button>
        )}
      </form>
    </main>
  );
}
