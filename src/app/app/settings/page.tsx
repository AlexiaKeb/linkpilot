"use client";

import { useState } from "react";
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

      <Card className="mt-6 max-w-2xl">
        <h2 className="text-base font-semibold">Recherche web de l&apos;agent (optionnel)</h2>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Par défaut, l&apos;agent est 100 % gratuit : il explore ta niche à partir de tes concurrents. Pour qu&apos;il cherche aussi directement sur le web (mentions de ta marque sans lien, pages qui citent tes concurrents, articles invités), tu peux brancher le moteur de recherche Brave.
        </p>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
          <li>Crée un compte sur api-dashboard.search.brave.com et génère une clé d&apos;API.</li>
          <li>Dans Supabase : Edge Functions → Secrets, ajoute un secret nommé <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">BRAVE_API_KEY</code> avec ta clé.</li>
        </ol>
        <p className="mt-3 text-xs text-zinc-500">
          À savoir : Brave n&apos;a plus de forfait gratuit sans carte. Il offre 5 $ de crédit par mois (environ 1 000 recherches), mais demande une carte bancaire pour activer le compte. Un lancement de l&apos;agent consomme environ 8 recherches. Ce n&apos;est pas nécessaire pour commencer.
        </p>
      </Card>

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
