"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { callTool } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Button, Card, EmptyState, PageHeader, ScoreRing, Notice, inputCls } from "@/components/ui";
import type { AuditResult, Site } from "@/lib/types";
import { domainOf } from "@/lib/types";

const LEVEL = {
  ok: { dot: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-400" },
  warn: { dot: "bg-amber-500", text: "text-amber-700 dark:text-amber-400" },
  error: { dot: "bg-red-500", text: "text-red-700 dark:text-red-400" },
};

export default function SitesPage() {
  const { sites, site, setSiteId, reloadSites } = useApp();
  const [domain, setDomain] = useState("");
  const [niche, setNiche] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [audit, setAudit] = useState<{ siteId: string; result: AuditResult } | null>(null);
  const [competitorInput, setCompetitorInput] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editDomain, setEditDomain] = useState("");

  async function saveDomain(s: Site) {
    const d = domainOf(editDomain);
    if (!d.includes(".")) {
      setError("Entre un domaine valide, par exemple monsite.com");
      return;
    }
    if (d !== s.domain) {
      const { error } = await supabase.from("sites").update({ domain: d, name: null, description: null, keywords: [] }).eq("id", s.id);
      if (error) {
        setError(error.code === "23505" ? "Ce site est déjà ajouté." : error.message);
        return;
      }
      await reloadSites();
    }
    setError(null);
    setEditId(null);
  }

  async function addSite(e: React.FormEvent) {
    e.preventDefault();
    const d = domainOf(domain);
    if (!d.includes(".")) {
      setError("Entre un domaine valide, par exemple monsite.com");
      return;
    }
    setSaving(true);
    setError(null);
    const { data, error } = await supabase.from("sites").insert({ domain: d, niche: niche.trim() || null }).select("id").single();
    if (error) setError(error.code === "23505" ? "Ce site est déjà ajouté." : error.message);
    else {
      setDomain("");
      setNiche("");
      await reloadSites();
      if (data) setSiteId(data.id);
    }
    setSaving(false);
  }

  async function analyze(s: Site) {
    setBusyId(s.id);
    setError(null);
    try {
      const r = await callTool<AuditResult>("analyze", { url: `https://${s.domain}` });
      const patch = {
        name: s.name || r.siteName || null,
        description: s.description || r.description || null,
        niche: s.niche || r.keywords.slice(0, 3).join(", ") || null,
        keywords: r.keywords,
      };
      const { error } = await supabase.from("sites").update(patch).eq("id", s.id);
      if (error) throw new Error(error.message);
      await reloadSites();
      setAudit({ siteId: s.id, result: r });
    } catch (e) {
      setError(`Analyse impossible : ${(e as Error).message}`);
    }
    setBusyId(null);
  }

  async function saveField(s: Site, patch: Partial<Site>) {
    const { error } = await supabase.from("sites").update(patch).eq("id", s.id);
    if (error) setError(error.message);
    else await reloadSites();
  }

  async function remove(s: Site) {
    if (!confirm(`Supprimer ${s.domain} et toutes ses opportunités ?`)) return;
    const { error } = await supabase.from("sites").delete().eq("id", s.id);
    if (error) setError(error.message);
    else {
      setAudit(null);
      await reloadSites();
    }
  }

  async function addCompetitor(s: Site) {
    const d = domainOf(competitorInput);
    if (!d.includes(".") || s.competitors.includes(d)) return;
    await saveField(s, { competitors: [...s.competitors, d] });
    setCompetitorInput("");
  }

  return (
    <>
      <PageHeader title="Mes sites" subtitle="Ajoute ton site : LinkPilot l'analyse pour comprendre ta niche, tes mots-clés et préparer des emails pertinents." />

      <Card>
        <form onSubmit={addSite} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
          <input required value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="monsite.com" aria-label="Domaine" className={inputCls} />
          <input value={niche} onChange={(e) => setNiche(e.target.value)} placeholder="Ta niche (facultatif)" aria-label="Niche" className={inputCls} />
          <Button type="submit" loading={saving}>
            Ajouter
          </Button>
        </form>
      </Card>
      {error && (
        <div className="mt-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}

      <div className="mt-6 space-y-4">
        {sites.length === 0 && <EmptyState title="Aucun site" text="Ajoute ton premier site avec le formulaire ci-dessus." />}
        {sites.map((s) => (
          <Card key={s.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {editId === s.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveDomain(s);
                      }}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <input autoFocus value={editDomain} onChange={(e) => setEditDomain(e.target.value)} aria-label="Domaine du site" className={`${inputCls} !w-56`} />
                      <Button type="submit" size="sm">Enregistrer</Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditId(null)}>Annuler</Button>
                    </form>
                  ) : (
                    <h2 className="break-all text-lg font-semibold">{s.domain}</h2>
                  )}
                  {site?.id === s.id && <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">Actif</span>}
                </div>
                <p className="text-sm text-zinc-500">{s.name || "Nom du site non défini"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {site?.id !== s.id && (
                  <Button variant="secondary" size="sm" onClick={() => setSiteId(s.id)}>
                    Choisir
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setEditId(s.id);
                    setEditDomain(s.domain);
                  }}
                >
                  Modifier
                </Button>
                <Button size="sm" loading={busyId === s.id} onClick={() => analyze(s)}>
                  {s.description ? "Relancer l'analyse" : "Analyser le site"}
                </Button>
                <Button variant="danger" size="sm" onClick={() => remove(s)}>
                  Supprimer
                </Button>
              </div>
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-500">Nom de la marque (utilisé dans les emails)</label>
                <input defaultValue={s.name ?? ""} onBlur={(e) => e.target.value !== (s.name ?? "") && saveField(s, { name: e.target.value.trim() || null })} className={inputCls} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-500">Niche</label>
                <input defaultValue={s.niche ?? ""} onBlur={(e) => e.target.value !== (s.niche ?? "") && saveField(s, { niche: e.target.value.trim() || null })} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-500">Présentation en une phrase (reprise dans les emails)</label>
                <textarea
                  rows={2}
                  defaultValue={s.description ?? ""}
                  onBlur={(e) => e.target.value !== (s.description ?? "") && saveField(s, { description: e.target.value.trim() || null })}
                  className={inputCls}
                />
              </div>
            </div>

            {s.keywords.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium text-zinc-500">Mots-clés détectés</p>
                <div className="flex flex-wrap gap-2">
                  {s.keywords.map((k) => (
                    <span key={k} className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs dark:bg-zinc-800">
                      {k}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="mb-2 text-xs font-medium text-zinc-500">Concurrents (pour repérer les sites qui les citent)</p>
              <div className="flex flex-wrap items-center gap-2">
                {s.competitors.map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-300">
                    {c}
                    <button aria-label={`Retirer ${c}`} onClick={() => saveField(s, { competitors: s.competitors.filter((x) => x !== c) })} className="font-bold">
                      ×
                    </button>
                  </span>
                ))}
                <input
                  value={site?.id === s.id ? competitorInput : ""}
                  onFocus={() => setSiteId(s.id)}
                  onChange={(e) => setCompetitorInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCompetitor(s))}
                  placeholder="concurrent.com + Entrée"
                  aria-label="Ajouter un concurrent"
                  className="w-48 rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
            </div>

            {audit?.siteId === s.id && (
              <div className="mt-6 border-t border-zinc-200 pt-6 dark:border-zinc-800">
                <div className="flex flex-wrap items-center gap-6">
                  <ScoreRing value={audit.result.score} />
                  <div>
                    <h3 className="text-base font-semibold">Audit SEO de ta page d&apos;accueil</h3>
                    <p className="mt-1 max-w-md text-sm text-zinc-500">
                      {audit.result.score >= 80 ? "Solide : ton site est bien préparé pour recevoir des liens." : "Corrige ces points : ils renforcent la valeur de chaque backlink que tu obtiens."}
                    </p>
                    <p className="mt-2 text-xs text-zinc-500">
                      {audit.result.words} mots · {audit.result.internalLinks} liens internes · {audit.result.externalLinks} liens externes
                    </p>
                  </div>
                </div>
                <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                  {audit.result.checks.map((c) => (
                    <li key={c.label} className="flex gap-3 rounded-lg border border-zinc-100 p-3 text-sm dark:border-zinc-800">
                      <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${LEVEL[c.level].dot}`} />
                      <div>
                        <p className={`font-semibold ${LEVEL[c.level].text}`}>{c.label}</p>
                        <p className="text-zinc-600 dark:text-zinc-400">{c.detail}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
