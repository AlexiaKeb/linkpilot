"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Site = {
  id: string;
  domain: string;
  niche: string | null;
  created_at: string;
};

function cleanDomain(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split("/")[0];
}

export default function Dashboard() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [sites, setSites] = useState<Site[]>([]);
  const [domain, setDomain] = useState("");
  const [niche, setNiche] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function loadSites() {
    const { data, error } = await supabase
      .from("sites")
      .select("id, domain, niche, created_at")
      .order("created_at", { ascending: false });
    if (error) setError(error.message);
    else setSites(data ?? []);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace("/login/");
        return;
      }
      setEmail(data.session.user.email ?? "");
      setReady(true);
      loadSites();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function addSite(e: React.FormEvent) {
    e.preventDefault();
    const d = cleanDomain(domain);
    if (!d.includes(".")) {
      setError("Entre un domaine valide, par exemple monsite.com");
      return;
    }
    setSaving(true);
    setError(null);
    const { error } = await supabase.from("sites").insert({ domain: d, niche: niche.trim() || null });
    if (error) setError(error.code === "23505" ? "Ce site est déjà ajouté." : error.message);
    else {
      setDomain("");
      setNiche("");
      await loadSites();
    }
    setSaving(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  if (!ready) return <div className="flex-1 p-8 text-zinc-500">Chargement…</div>;

  return (
    <div className="flex-1 bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
        <span className="text-lg font-bold">LinkPilot</span>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-zinc-500">{email}</span>
          <button onClick={signOut} className="underline">
            Déconnexion
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-8">
        <h1 className="text-2xl font-bold">Tes sites</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Ajoute le site pour lequel tu veux obtenir des backlinks.
        </p>

        <form onSubmit={addSite} className="mt-6 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input
            required
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="monsite.com"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <input
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            placeholder="Ta niche (ex : cosmétique bio)"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            Ajouter
          </button>
        </form>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <ul className="mt-8 space-y-3">
          {sites.length === 0 && (
            <li className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-zinc-500 dark:border-zinc-700">
              Aucun site pour l&apos;instant. Ajoute le premier ci-dessus.
            </li>
          )}
          {sites.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
            >
              <div>
                <p className="font-semibold">{s.domain}</p>
                <p className="text-sm text-zinc-500">{s.niche ?? "Niche à définir"}</p>
              </div>
              <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                Analyse bientôt disponible
              </span>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
