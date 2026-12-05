"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { callTool } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Button, Card, Notice, PageHeader, inputCls } from "@/components/ui";

export default function SettingsPage() {
  const { profile, setProfile, email } = useApp();
  const [name, setName] = useState(profile.name);
  const [saved, setSaved] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setProfile({ name: name.trim() });
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <>
      <PageHeader title="Réglages" subtitle="Ces informations servent à signer et personnaliser tes emails." />

      <Card>
        <form onSubmit={save} className="max-w-md space-y-4">
          <div>
            <label htmlFor="name" className="mb-1 block text-sm font-medium">
              Ton prénom (signature des emails)
            </label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alexia" className={inputCls} />
            <p className="mt-1 text-xs text-zinc-500">Enregistré sur cet appareil. Il s&apos;applique aux prochains emails préparés.</p>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Compte</label>
            <input value={email} readOnly className={`${inputCls} opacity-70`} />
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit">Enregistrer</Button>
            {saved && <span className="text-sm text-emerald-600">Enregistré ✓</span>}
          </div>
        </form>
      </Card>

      <SearchKeyCard />

      <div className="mt-6 max-w-2xl">
        <Notice kind="info">
          <p className="font-semibold">Comment partent les emails ?</p>
          <p className="mt-1">
            Tu valides chaque email dans la boîte d&apos;approbation, puis tu l&apos;envoies depuis ta propre messagerie en un clic. Les relances à J+4 et J+9 sont programmées automatiquement. L&apos;envoi direct depuis LinkPilot (sans quitter l&apos;outil) est prévu dans une prochaine version.
          </p>
        </Notice>
      </div>
    </>
  );
}

function SearchKeyCard() {
  const [provider, setProvider] = useState<"serper" | "brave">("serper");
  const [key, setKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    supabase
      .from("user_settings")
      .select("search_provider,search_key")
      .maybeSingle()
      .then(({ data }) => {
        if (data?.search_key) {
          setSaved(true);
          if (data.search_provider === "serper" || data.search_provider === "brave") setProvider(data.search_provider);
        }
      });
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const k = key.trim();
    if (!k) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.from("user_settings").upsert({ search_provider: provider, search_key: k, updated_at: new Date().toISOString() });
    if (error) {
      setMsg({ kind: "error", text: error.message });
      setBusy(false);
      return;
    }
    try {
      const r = await callTool<{ results: unknown[] }>("agent-search", { query: "publicité facebook e-commerce" });
      setMsg({ kind: "success", text: `Clé enregistrée et testée : ${r.results.length} résultats reçus. L'agent peut maintenant chercher sur le web.` });
      setSaved(true);
      setKey("");
    } catch (err) {
      setMsg({ kind: "error", text: `Clé enregistrée mais le test a échoué : ${(err as Error).message}` });
    }
    setBusy(false);
  }

  async function remove() {
    await supabase.from("user_settings").delete().not("user_id", "is", null);
    setSaved(false);
    setMsg(null);
  }

  return (
    <Card className="mt-6 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Recherche web de l&apos;agent</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${saved ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"}`}>
          {saved ? "Activée" : "Non configurée"}
        </span>
      </div>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Sans recherche web, l&apos;agent ne voit que les sites autour de tes concurrents. Avec une clé, il cherche lui-même sur Google les pages qui citent tes concurrents, les pages de ressources et les blogs qui acceptent des articles invités.
      </p>
      <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
        <li>Crée un compte sur serper.dev (des recherches de départ sont offertes) ou sur api-dashboard.search.brave.com.</li>
        <li>Copie ta clé d&apos;API et colle-la ci-dessous.</li>
      </ol>
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-[auto_1fr_auto]">
        <select value={provider} onChange={(e) => setProvider(e.target.value as "serper" | "brave")} aria-label="Fournisseur" className={inputCls}>
          <option value="serper">Serper (Google)</option>
          <option value="brave">Brave Search</option>
        </select>
        <input value={key} onChange={(e) => setKey(e.target.value)} type="password" autoComplete="off" placeholder={saved ? "Clé enregistrée : colle-en une autre pour la remplacer" : "Colle ta clé d'API"} aria-label="Clé d'API" className={inputCls} />
        <Button type="submit" loading={busy} disabled={!key.trim()}>Enregistrer</Button>
      </form>
      {msg && (
        <div className="mt-3">
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}
      {saved && (
        <button type="button" onClick={remove} className="mt-3 text-xs font-medium text-red-600 hover:underline">
          Supprimer ma clé
        </button>
      )}
      <p className="mt-3 text-xs text-zinc-500">
        La clé reste dans ta base de données, accessible uniquement par ton compte. Les offres gratuites changent : vérifie les conditions actuelles sur le site du fournisseur avant de t&apos;inscrire. Un lancement de l&apos;agent consomme environ 12 recherches.
      </p>
    </Card>
  );
}
