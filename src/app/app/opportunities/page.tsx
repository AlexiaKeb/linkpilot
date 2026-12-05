"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader, inputCls } from "@/components/ui";
import { findContact, insertOpportunity, prepareDraft } from "@/lib/opps";
import { OPP_TYPES, STATUSES, STATUS_LABEL, STATUS_STYLE } from "@/lib/types";
import type { OppStatus, OppType, Opportunity } from "@/lib/types";

export default function OpportunitiesPage() {
  const { site, profile, refreshPending } = useApp();
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [filter, setFilter] = useState<OppStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);

  const [url, setUrl] = useState("");
  const [type, setType] = useState<OppType>("resource_page");
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [csv, setCsv] = useState("");
  const [showCsv, setShowCsv] = useState(false);
  const [bulk, setBulk] = useState<{ done: number; total: number; ready: number } | null>(null);

  const load = useCallback(async () => {
    if (!site) return;
    const { data, error } = await supabase
      .from("opportunities")
      .select("*")
      .eq("site_id", site.id)
      .order("score", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) setMsg({ kind: "error", text: error.message });
    else setOpps((data as Opportunity[]) ?? []);
    setLoading(false);
  }, [site]);

  useEffect(() => {
    load();
  }, [load]);

  if (!site) {
    return <EmptyState title="Ajoute d'abord un site" text="Les opportunités sont rattachées à un site." action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>} />;
  }

  const setB = (id: string, v: boolean) => setBusy((b) => ({ ...b, [id]: v }));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!site) return;
    const r = await insertOpportunity(site.id, { type, url, title, reason });
    if (r === "ok") {
      setUrl("");
      setTitle("");
      setReason("");
      setMsg({ kind: "success", text: "Opportunité ajoutée." });
      load();
    } else setMsg({ kind: "error", text: r === "duplicate" ? "Cette URL est déjà dans tes opportunités." : r });
  }

  async function importCsv() {
    if (!site) return;
    const urls = Array.from(new Set((csv.match(/https?:\/\/[^\s,;"']+/gi) ?? []).map((u) => u.replace(/[)\].]+$/, ""))));
    if (urls.length === 0) {
      setMsg({ kind: "error", text: "Aucune URL trouvée dans le texte collé." });
      return;
    }
    let ok = 0;
    let dup = 0;
    for (const u of urls.slice(0, 200)) {
      const r = await insertOpportunity(site.id, { type: "competitor_gap", url: u, reason: "Page qui cite un concurrent" });
      if (r === "ok") ok++;
      else if (r === "duplicate") dup++;
    }
    setCsv("");
    setShowCsv(false);
    setMsg({ kind: "success", text: `${ok} opportunité${ok > 1 ? "s" : ""} importée${ok > 1 ? "s" : ""}${dup ? ` (${dup} déjà présente${dup > 1 ? "s" : ""})` : ""}.` });
    load();
  }

  async function contact(o: Opportunity) {
    setB(o.id, true);
    try {
      const r = await findContact(o);
      setNotes((n) => ({ ...n, [o.id]: r.message }));
      if (r.email) load();
    } catch (e) {
      setNotes((n) => ({ ...n, [o.id]: (e as Error).message }));
    }
    setB(o.id, false);
  }

  async function draft(o: Opportunity) {
    if (!site) return;
    setB(o.id, true);
    const r = await prepareDraft(o, site, profile);
    if (r !== "ok" && r !== "exists") setMsg({ kind: "error", text: r });
    else setNotes((n) => ({ ...n, [o.id]: r === "ok" ? "Email prêt dans ta boîte d'approbation." : "Un email existe déjà." }));
    await load();
    await refreshPending();
    setB(o.id, false);
  }

  async function setStatus(o: Opportunity, status: OppStatus) {
    const { error } = await supabase.from("opportunities").update({ status }).eq("id", o.id);
    if (error) setMsg({ kind: "error", text: error.message });
    else {
      if (status === "replied" || status === "rejected" || status === "won") {
        await supabase.from("emails").update({ status: "skipped" }).eq("opportunity_id", o.id).eq("status", "draft").gt("step", 0);
      }
      await load();
      await refreshPending();
    }
  }

  async function won(o: Opportunity) {
    if (!site) return;
    const src = prompt("Adresse de la page qui contient maintenant ton lien :", o.target_url);
    if (!src) return;
    const { error } = await supabase.from("links").insert({ site_id: site.id, opportunity_id: o.id, source_url: src.trim(), anchor: null });
    if (error) {
      setMsg({ kind: "error", text: error.message });
      return;
    }
    await setStatus(o, "won");
    setMsg({ kind: "success", text: "Bravo ! Le lien est ajouté à « Liens obtenus » où tu peux le faire vérifier." });
  }

  async function remove(o: Opportunity) {
    if (!confirm("Supprimer cette opportunité ?")) return;
    await supabase.from("opportunities").delete().eq("id", o.id);
    load();
    refreshPending();
  }

  async function prepareAll() {
    if (!site) return;
    const todo = opps.filter((o) => o.status === "new").slice(0, 40);
    if (!todo.length) return;
    let done = 0;
    let ready = 0;
    setBulk({ done, total: todo.length, ready });
    let i = 0;
    await Promise.all(
      Array.from({ length: 2 }, async () => {
        while (i < todo.length) {
          const o = todo[i++];
          try {
            let email = o.contact_email;
            if (!email) email = (await findContact(o)).email;
            if (email && (await prepareDraft({ ...o, contact_email: email }, site, profile)) === "ok") ready++;
          } catch {
            /* contact introuvable : l'opportunité reste dans la liste */
          }
          done++;
          setBulk({ done, total: todo.length, ready });
        }
      }),
    );
    setMsg({ kind: "success", text: `${ready} email${ready > 1 ? "s" : ""} prêt${ready > 1 ? "s" : ""} à valider sur ${todo.length} sites traités.` });
    setBulk(null);
    await load();
    await refreshPending();
  }

  const newCount = opps.filter((o) => o.status === "new").length;
  const shown = filter === "all" ? opps : opps.filter((o) => o.status === filter);
  const counts = (s: OppStatus) => opps.filter((o) => o.status === s).length;

  return (
    <>
      <PageHeader
        title="Opportunités"
        subtitle="Les sites susceptibles de te donner un lien. Trouve leur contact, prépare l'email, et suis chaque échange."
        action={<LinkButton href="/app/tools/" variant="secondary">Trouver des opportunités</LinkButton>}
      />

      <Card>
        <form onSubmit={add} className="grid gap-3 md:grid-cols-[2fr_1.2fr]">
          <input required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://page-qui-pourrait-te-lier.com/article" aria-label="URL de la page" className={inputCls} />
          <select value={type} onChange={(e) => setType(e.target.value as OppType)} aria-label="Type d'opportunité" className={inputCls}>
            {(Object.keys(OPP_TYPES) as OppType[]).map((t) => (
              <option key={t} value={t}>
                {OPP_TYPES[t].label}
              </option>
            ))}
          </select>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre de la page (facultatif)" aria-label="Titre" className={inputCls} />
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pourquoi cette page ? (facultatif)" aria-label="Raison" className={inputCls} />
          <div className="flex flex-wrap gap-3 md:col-span-2">
            <Button type="submit">Ajouter l&apos;opportunité</Button>
            <Button variant="secondary" onClick={() => setShowCsv((s) => !s)}>
              Importer une liste d&apos;URL
            </Button>
          </div>
        </form>
        <p className="mt-3 text-xs text-zinc-500">{OPP_TYPES[type].hint}</p>
        {showCsv && (
          <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
              Colle ici une liste d&apos;URL (une par ligne, ou un export CSV). Idéal pour les pages qui lient tes concurrents : elles seront ajoutées comme « Lien d&apos;un concurrent ».
            </p>
            <textarea rows={5} value={csv} onChange={(e) => setCsv(e.target.value)} className={inputCls} placeholder={"https://site-a.com/guide\nhttps://site-b.com/ressources"} />
            <div className="mt-3">
              <Button onClick={importCsv}>Importer</Button>
            </div>
          </div>
        )}
      </Card>

      {msg && (
        <div className="mt-4">
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}

      {newCount > 0 && (
        <Card className="mt-4 !p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">{newCount} site{newCount > 1 ? "s" : ""} sans email préparé</p>
              <p className="text-xs text-zinc-500">En un clic : l&apos;agent trouve le contact de chaque site et rédige l&apos;email. Tu relis ensuite dans « Emails à valider ».</p>
            </div>
            <Button onClick={prepareAll} loading={!!bulk}>
              {bulk ? `${bulk.done}/${bulk.total} traités…` : "Préparer tous les emails"}
            </Button>
          </div>
        </Card>
      )}

      <div className="mt-6 flex flex-wrap gap-2" role="tablist" aria-label="Filtrer par statut">
        {(["all", ...STATUSES] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={filter === s}
            onClick={() => setFilter(s)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
              filter === s ? "bg-indigo-600 text-white" : "bg-white text-zinc-600 hover:bg-zinc-100 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800"
            }`}
          >
            {s === "all" ? `Toutes (${opps.length})` : `${STATUS_LABEL[s]} (${counts(s)})`}
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {loading && <p className="text-sm text-zinc-500">Chargement…</p>}
        {!loading && shown.length === 0 && (
          <EmptyState
            title={opps.length === 0 ? "Aucune opportunité" : "Rien dans ce filtre"}
            text={opps.length === 0 ? "Ajoute une URL ci-dessus, ou utilise les outils pour en trouver (liens cassés, contacts…)." : "Change de filtre pour voir les autres opportunités."}
          />
        )}
        {shown.map((o) => (
          <Card key={o.id} className="!p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <a href={o.target_url} target="_blank" rel="noopener noreferrer" className="break-all text-base font-semibold hover:underline">
                    {o.target_domain}
                  </a>
                  <Badge className={OPP_TYPES[o.type].style}>{OPP_TYPES[o.type].label}</Badge>
                  <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                </div>
                <p className="mt-1 truncate text-sm text-zinc-600 dark:text-zinc-400">{o.title || o.target_url}</p>
                {o.reason && <p className="mt-0.5 text-xs text-zinc-500">{o.reason}</p>}
                <p className="mt-2 text-xs">
                  {o.contact_email ? (
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">✓ {o.contact_email}</span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400">Pas encore d&apos;email de contact</span>
                  )}
                  <span className="ml-3 text-zinc-500">Chances : {o.score}/100</span>
                </p>
                {notes[o.id] && <p className="mt-1 text-xs text-indigo-700 dark:text-indigo-300">{notes[o.id]}</p>}
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
                {!o.contact_email && ["new", "drafted"].includes(o.status) && (
                  <Button size="sm" variant="secondary" loading={busy[o.id]} onClick={() => contact(o)}>
                    Trouver le contact
                  </Button>
                )}
                {o.status === "new" && (
                  <Button size="sm" loading={busy[o.id]} onClick={() => draft(o)}>
                    Préparer l&apos;email
                  </Button>
                )}
                {o.status === "drafted" && (
                  <Link href="/app/inbox/" className="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300">
                    Valider dans la boîte →
                  </Link>
                )}
                {o.status === "sent" && (
                  <Button size="sm" variant="secondary" onClick={() => setStatus(o, "replied")}>
                    A répondu
                  </Button>
                )}
                {["sent", "replied"].includes(o.status) && (
                  <Button size="sm" onClick={() => won(o)}>
                    Lien obtenu
                  </Button>
                )}
                {["sent", "replied", "drafted", "approved", "new"].includes(o.status) && (
                  <Button size="sm" variant="ghost" onClick={() => setStatus(o, "rejected")}>
                    Refusé
                  </Button>
                )}
                <Button size="sm" variant="danger" onClick={() => remove(o)}>
                  Supprimer
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-xs text-zinc-500">
        Le score de chances dépend du type d&apos;opportunité (une mention sans lien se convertit mieux qu&apos;un article invité) et de la présence d&apos;un contact.
      </p>
    </>
  );
}
