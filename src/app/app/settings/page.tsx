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
