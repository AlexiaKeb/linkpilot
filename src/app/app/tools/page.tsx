"use client";

import { useState } from "react";
import { callTool } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Badge, Button, Card, LinkButton, Notice, PageHeader, ScoreRing, inputCls } from "@/components/ui";
import { insertOpportunity } from "@/lib/opps";
import type { AuditResult, BrokenResult, ContactsResult, VerifyResult } from "@/lib/types";

type ToolId = "audit" | "broken" | "contacts" | "verify";
const TOOLS: { id: ToolId; name: string; desc: string; placeholder: string }[] = [
  { id: "audit", name: "Audit SEO d'une page", desc: "Note sur 100 et liste des points à corriger : titre, description, H1, mobile, images…", placeholder: "https://monsite.com" },
  { id: "broken", name: "Détecteur de liens cassés", desc: "Scanne une page de ressources et repère les liens morts : l'occasion idéale de proposer ton contenu.", placeholder: "https://site-de-ta-niche.com/ressources" },
  { id: "contacts", name: "Chercheur d'emails", desc: "Trouve l'adresse du bon interlocuteur d'un site (rédaction, partenariats…) et vérifie qu'il peut recevoir des emails.", placeholder: "site-de-ta-niche.com" },
  { id: "verify", name: "Vérificateur de lien", desc: "Contrôle qu'une page te lie bien, avec quel texte, et si le lien est en nofollow.", placeholder: "https://page-qui-te-lie.com/article" },
];

const LEVEL_DOT = { ok: "bg-emerald-500", warn: "bg-amber-500", error: "bg-red-500" };

export default function ToolsPage() {
  const { site } = useApp();
  const [tool, setTool] = useState<ToolId>("audit");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditResult | null>(null);
  const [broken, setBroken] = useState<BrokenResult | null>(null);
  const [contacts, setContacts] = useState<ContactsResult | null>(null);
  const [verify, setVerify] = useState<VerifyResult | null>(null);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  const current = TOOLS.find((t) => t.id === tool)!;

  function reset(id: ToolId) {
    setTool(id);
    setInput("");
    setError(null);
    setInfo(null);
    setAudit(null);
    setBroken(null);
    setContacts(null);
    setVerify(null);
    setAdded({});
  }

  async function run(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      if (tool === "audit") setAudit(await callTool<AuditResult>("analyze", { url: input }));
      if (tool === "broken") setBroken(await callTool<BrokenResult>("broken-links", { url: input }));
      if (tool === "contacts") setContacts(await callTool<ContactsResult>("find-contacts", { domain: input }));
      if (tool === "verify") {
        if (!site) throw new Error("Ajoute d'abord un site : le vérificateur cherche des liens vers ton site actif.");
        setVerify(await callTool<VerifyResult>("verify-link", { url: input, domain: site.domain }));
      }
    } catch (err) {
      setError((err as Error).message);
    }
    setLoading(false);
  }

  async function addBroken(b: BrokenResult, item: BrokenResult["broken"][number]) {
    if (!site) return setError("Ajoute d'abord un site.");
    const r = await insertOpportunity(site.id, {
      type: "broken_link",
      url: b.page.url,
      title: b.page.title,
      reason: `${item.url} (${item.status ? "erreur " + item.status : item.reason})`,
    });
    if (r === "ok" || r === "duplicate") {
      setAdded((a) => ({ ...a, [item.url]: true }));
      setInfo(r === "ok" ? "Opportunité ajoutée. Retrouve-la dans « Opportunités »." : "Cette page est déjà dans tes opportunités.");
    } else setError(r);
  }

  async function addContactOpp() {
    if (!site || !contacts) return;
    const best = contacts.contacts[0];
    const r = await insertOpportunity(site.id, { type: "resource_page", url: contacts.domain, title: contacts.domain, contact_email: best?.email ?? null });
    setInfo(r === "ok" ? "Ajouté aux opportunités avec le meilleur contact." : r === "duplicate" ? "Ce site est déjà dans tes opportunités." : r);
  }

  return (
    <>
      <PageHeader title="Outils" subtitle="Des outils concrets pour trouver des opportunités, contacter les bonnes personnes et vérifier tes liens. Limite : 60 analyses toutes les 10 minutes." />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            onClick={() => reset(t.id)}
            aria-pressed={tool === t.id}
            className={`rounded-2xl border p-4 text-left transition-colors ${
              tool === t.id ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-600/20 dark:bg-indigo-950" : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900"
            }`}
          >
            <p className="font-semibold">{t.name}</p>
            <p className="mt-1 text-xs text-zinc-500">{t.desc}</p>
          </button>
        ))}
      </div>

      <Card className="mt-6">
        <form onSubmit={run} className="flex flex-col gap-3 sm:flex-row">
          <input required value={input} onChange={(e) => setInput(e.target.value)} placeholder={current.placeholder} aria-label={current.name} className={inputCls} />
          <Button type="submit" loading={loading}>
            Lancer
          </Button>
        </form>
        {tool === "verify" && site && <p className="mt-2 text-xs text-zinc-500">Recherche des liens vers {site.domain}.</p>}
      </Card>

      {error && (
        <div className="mt-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}
      {info && (
        <div className="mt-4">
          <Notice kind="success">{info}</Notice>
        </div>
      )}

      {audit && (
        <Card className="mt-6">
          <div className="flex flex-wrap items-center gap-6">
            <ScoreRing value={audit.score} />
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{audit.title || audit.url}</p>
              <p className="text-sm text-zinc-500">
                {audit.words} mots · {audit.internalLinks} liens internes · {audit.externalLinks} externes
              </p>
              {audit.keywords.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {audit.keywords.map((k) => (
                    <span key={k} className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs dark:bg-zinc-800">
                      {k}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {audit.checks.map((c) => (
              <li key={c.label} className="flex gap-3 rounded-lg border border-zinc-100 p-3 text-sm dark:border-zinc-800">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${LEVEL_DOT[c.level]}`} />
                <div>
                  <p className="font-semibold">{c.label}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">{c.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {broken && (
        <Card className="mt-6">
          <p className="font-semibold">{broken.page.title || broken.page.url}</p>
          <p className="text-sm text-zinc-500">
            {broken.checked} liens externes vérifiés · {broken.broken.length} cassé{broken.broken.length > 1 ? "s" : ""} · {broken.uncertain.length} incertain{broken.uncertain.length > 1 ? "s" : ""}
          </p>
          {broken.broken.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Aucun lien cassé détecté sur cette page. Essaie une page de ressources plus ancienne.</p>
          ) : (
            <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
              {broken.broken.map((b) => (
                <li key={b.url} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{b.url}</p>
                    <p className="text-xs text-zinc-500">
                      {b.anchor ? `« ${b.anchor} » · ` : ""}
                      {b.status ? `Erreur ${b.status}` : b.reason}
                    </p>
                  </div>
                  <Button size="sm" variant={added[b.url] ? "secondary" : "primary"} disabled={added[b.url]} onClick={() => addBroken(broken, b)}>
                    {added[b.url] ? "Ajouté ✓" : "Créer l'opportunité"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {contacts && (
        <Card className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{contacts.domain}</p>
              <p className="text-sm text-zinc-500">
                {contacts.pagesScanned.length} pages analysées ·{" "}
                {contacts.mxValid ? <span className="text-emerald-600">le domaine reçoit des emails</span> : <span className="text-red-600">aucun serveur mail détecté</span>}
                {contacts.hasContactForm && " · formulaire de contact présent"}
              </p>
            </div>
            {contacts.contacts.length > 0 && (
              <Button size="sm" onClick={addContactOpp}>
                Ajouter aux opportunités
              </Button>
            )}
          </div>
          {contacts.contacts.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Aucun email public trouvé. Utilise le formulaire de contact du site, ou cherche l&apos;auteur sur LinkedIn.</p>
          ) : (
            <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
              {contacts.contacts.map((c) => (
                <li key={c.email} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="truncate font-medium">{c.email}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Badge className="bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{c.kind}</Badge>
                    <span className="w-10 text-right text-xs tabular-nums text-zinc-500">{c.score}%</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {verify && (
        <Card className="mt-6">
          <div className="flex items-center gap-3">
            <span className={`flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold text-white ${verify.found ? "bg-emerald-500" : "bg-red-500"}`}>{verify.found ? "✓" : "✕"}</span>
            <div>
              <p className="font-semibold">{verify.message}</p>
              <p className="text-sm text-zinc-500">Code de réponse de la page : {verify.status}</p>
            </div>
          </div>
          {verify.links.length > 0 && (
            <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
              {verify.links.map((l, i) => (
                <li key={i} className="py-3 text-sm">
                  <p className="truncate font-medium">{l.href}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                    Texte du lien : « {l.anchor || "image ou vide"} »
                    {l.nofollow ? <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">nofollow</Badge> : <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">dofollow</Badge>}
                    {l.sponsored && <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">sponsorisé</Badge>}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {!site && (
        <div className="mt-6">
          <LinkButton href="/app/sites/" variant="secondary">
            Ajouter mon site pour enregistrer les résultats
          </LinkButton>
        </div>
      )}
      <p className="mt-8 text-xs text-zinc-500">
        Les outils lisent uniquement des pages publiques, comme le ferait un visiteur. Cible des sites réellement proches de ta thématique : un lien pertinent vaut bien plus que dix liens sans rapport.
      </p>
    </>
  );
}
