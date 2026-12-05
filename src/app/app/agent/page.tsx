"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { callTool } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader } from "@/components/ui";
import { findContact, insertOpportunity, prepareDraft } from "@/lib/opps";
import { OPP_TYPES, domainOf } from "@/lib/types";
import { inputCls } from "@/components/ui";
import type { OppType, Opportunity } from "@/lib/types";

type SiteCtx = { domain: string; name: string | null; niche: string | null; keywords: string[]; competitors: string[] };
type Plan = { provider: "serper" | "brave" | "ddg" | "none"; seeds: string[]; queries: string[] };
type Discover = { url: string; outbound: { url: string; domain: string; anchor: string }[]; hints: string[] };
type Search = { results: { url: string; title: string; snippet: string }[] };
type Qualified =
  | { skip: true; why: string; url: string }
  | { skip: false; type: OppType; url: string; title: string; score: number; reason: string; relevance: number };

type LogLine = { text: string; kind: "step" | "ok" | "warn" };
type Found = { type: OppType; url: string; title: string; score: number; reason: string };

const MAX_QUALIFY = 36;

async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        await fn(items[k]);
      }
    }),
  );
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export default function AgentPage() {
  const { site, profile, refreshPending, reloadSites } = useApp();
  const [compInput, setCompInput] = useState("");
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [found, setFound] = useState<Found[]>([]);
  const [summary, setSummary] = useState<{ found: number; contacts: number; drafts: number; scanned: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<"serper" | "brave" | "ddg" | "none" | null>(null);
  const stop = useRef(false);

  useEffect(() => {
    if (!site) return;
    callTool<Plan>("agent-seeds", { site: { domain: site.domain, name: site.name, niche: site.niche, keywords: site.keywords, competitors: site.competitors } })
      .then((p) => setProvider(p.provider))
      .catch(() => setProvider(null));
  }, [site]);

  if (!site) {
    return <EmptyState title="Ajoute d'abord un site" text="L'agent prospecte pour ton site actif." action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>} />;
  }
  const s = site;
  const typed = compInput.split(/[\s,;]+/).map((x) => domainOf(x)).filter((x) => x && x.includes("."));
  const allComp = [...new Set([...s.competitors, ...typed])];
  let ctx: SiteCtx = { domain: s.domain, name: s.name, niche: s.niche, keywords: s.keywords, competitors: allComp };
  const analyzed = !!s.description || s.keywords.length > 0;
  const hasCompetitors = allComp.length > 0;
  const seenKey = `lp_seen_${s.id}`;

  const say = (text: string, kind: LogLine["kind"] = "step") => setLog((l) => [...l, { text, kind }]);

  function readSeen(): Set<string> {
    try {
      return new Set<string>(JSON.parse(localStorage.getItem(seenKey) ?? "[]"));
    } catch {
      return new Set();
    }
  }
  function writeSeen(set: Set<string>) {
    try {
      localStorage.setItem(seenKey, JSON.stringify([...set].slice(-2000)));
    } catch {
      /* stockage indisponible */
    }
  }

  async function run() {
    stop.current = false;
    setRunning(true);
    setLog([]);
    setFound([]);
    setSummary(null);
    setError(null);
    try {
      // Étape 0 : tout se prépare tout seul (analyse du site, enregistrement des sites saisis)
      if (!analyzed) {
        say("J'analyse ton site pour comprendre ton activité…");
        try {
          const r = await callTool<{ siteName?: string; description?: string; keywords: string[] }>("analyze", { url: `https://${s.domain}` });
          const patch = { name: s.name || r.siteName || null, description: s.description || r.description || null, niche: s.niche || r.keywords.slice(0, 3).join(", ") || null, keywords: r.keywords };
          await supabase.from("sites").update(patch).eq("id", s.id);
          ctx = { ...ctx, ...patch, name: patch.name, niche: patch.niche, keywords: patch.keywords };
        } catch (e) {
          say(`Analyse du site impossible (${(e as Error).message}), je continue avec ce que je sais.`, "warn");
        }
      }
      if (typed.length) {
        await supabase.from("sites").update({ competitors: allComp }).eq("id", s.id);
        setCompInput("");
      }
      await reloadSites();
      const { data: existing } = await supabase.from("opportunities").select("target_domain").eq("site_id", s.id);
      const known = new Set<string>((existing ?? []).map((e: { target_domain: string }) => e.target_domain));
      const seen = readSeen();

      say("Je prépare ma mission pour " + s.domain + "…");
      const plan = await callTool<Plan>("agent-seeds", { site: ctx });
      setProvider(plan.provider);

      // domaine -> meilleure page candidate
      // (le poids s'additionne : un site cité par plusieurs concurrents ou trouvé par recherche passe en premier)
      const cand = new Map<string, { url: string; weight: number; best: number }>();
      const addCand = (url: string, weight: number) => {
        const d = hostOf(url);
        if (d === s.domain || known.has(d) || seen.has(d)) return;
        const cur = cand.get(d);
        if (!cur) cand.set(d, { url, weight, best: weight });
        else {
          cur.weight += weight;
          if (weight > cur.best) {
            cur.url = url;
            cur.best = weight;
          }
        }
      };

      // 1) Exploration à partir des concurrents
      if (plan.seeds.length) {
        say(`J'explore ${plan.seeds.length} site${plan.seeds.length > 1 ? "s" : ""} de ta niche pour repérer les acteurs et les pages de ressources…`);
        await pool(plan.seeds, 2, async (seed) => {
          if (stop.current) return;
          try {
            const d = await callTool<Discover>("agent-discover", { url: seed, site: ctx });
            d.outbound.forEach((o) => addCand(o.url, 1));
            for (const h of d.hints.slice(0, 2)) {
              if (stop.current) break;
              try {
                const d2 = await callTool<Discover>("agent-discover", { url: h, site: ctx });
                d2.outbound.forEach((o) => addCand(o.url, 2));
              } catch {
                /* page secondaire inaccessible */
              }
            }
          } catch (e) {
            say(`${hostOf(seed)} : ${(e as Error).message}`, "warn");
          }
        });
        say(`${cand.size} sites candidats repérés autour de tes concurrents.`, "ok");
      } else {
        say("Je n'ai aucun site de ta niche pour démarrer. Indique-en un ci-dessus.", "warn");
      }

      // 2) Recherche web (si un moteur est configuré)
      if (plan.provider !== "none" && plan.queries.length && !stop.current) {
        say(plan.provider === "ddg" ? `Je lance ${plan.queries.length} recherches web gratuites (mode expérimental)…` : `Je lance ${plan.queries.length} recherches web ciblées…`);
        let blocked = false;
        await pool(plan.queries, plan.provider === "ddg" ? 1 : 2, async (q) => {
          if (blocked) return;
          if (stop.current) return;
          try {
            const r = await callTool<Search>("agent-search", { query: q });
            r.results.forEach((x) => addCand(x.url, 4));
          } catch (e) {
            const m = (e as Error).message;
            if (plan.provider === "ddg" && /bloquée/.test(m)) blocked = true;
            say(blocked ? m : `Recherche « ${q.slice(0, 40)} » : ${m}`, "warn");
          }
        });
        say(`${cand.size} candidats au total après recherche.`, "ok");
      } else if (plan.provider === "none") {
        say("Mode gratuit : exploration à partir de tes concurrents (aucun moteur de recherche configuré).", "step");
      }

      const ranked = [...cand.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_QUALIFY);
      if (ranked.length === 0) {
        say("Je n'ai trouvé aucun nouveau site à analyser. Indique d'autres sites de ta niche et relance.", "warn");
        setSummary({ found: 0, contacts: 0, drafts: 0, scanned: 0 });
        setRunning(false);
        return;
      }

      // 3) Qualification
      say(`J'analyse ${ranked.length} sites : pertinence, angle de lien, liens cassés…`);
      const good: Found[] = [];
      let scanned = 0;
      const whys = new Map<string, number>();
      await pool(ranked, 3, async (c) => {
        if (stop.current) return;
        try {
          const v = await callTool<Qualified>("agent-qualify", { url: c.url, site: ctx });
          scanned++;
          seen.add(hostOf(c.url));
          if (v.skip) whys.set(v.why, (whys.get(v.why) ?? 0) + 1);
          if (!v.skip) {
            const f: Found = { type: v.type, url: v.url, title: v.title, score: v.score, reason: v.reason };
            good.push(f);
            setFound((x) => [...x, f].sort((a, b) => b.score - a.score));
          }
        } catch {
          scanned++;
          seen.add(hostOf(c.url));
        }
      });
      writeSeen(seen);
      if (whys.size) say("Sites écartés : " + [...whys.entries()].map(([w, n]) => `${n} × ${w}`).join(", ") + ".", "warn");
      say(`${good.length} opportunité${good.length > 1 ? "s" : ""} qualifiée${good.length > 1 ? "s" : ""} sur ${scanned} sites analysés.`, "ok");

      // 4) Enregistrement
      for (const f of good) await insertOpportunity(s.id, { type: f.type, url: f.url, title: f.title, reason: f.reason, score: f.score });

      // 5) Contacts + emails
      let contacts = 0;
      let drafts = 0;
      if (good.length && !stop.current) {
        say("Je cherche les adresses de contact et je prépare les emails…");
        const { data: rows } = await supabase
          .from("opportunities")
          .select("*")
          .eq("site_id", s.id)
          .eq("status", "new")
          .is("contact_email", null)
          .order("score", { ascending: false })
          .limit(10);
        await pool((rows as Opportunity[]) ?? [], 2, async (o) => {
          if (stop.current) return;
          try {
            const c = await findContact(o);
            if (c.email) {
              contacts++;
              const r = await prepareDraft({ ...o, contact_email: c.email }, s, profile);
              if (r === "ok") drafts++;
            }
          } catch {
            /* contact introuvable : l'opportunité reste dans la liste */
          }
        });
        say(`${contacts} contact${contacts > 1 ? "s" : ""} trouvé${contacts > 1 ? "s" : ""}, ${drafts} email${drafts > 1 ? "s" : ""} prêt${drafts > 1 ? "s" : ""} à valider.`, "ok");
      }
      await refreshPending();
      setSummary({ found: good.length, contacts, drafts, scanned });
    } catch (e) {
      setError((e as Error).message);
    }
    setRunning(false);
  }

  return (
    <>
      <PageHeader
        title="Trouver des backlinks"
        subtitle="Un seul bouton : l'agent cherche les sites qui peuvent te faire un lien, trouve le contact et écrit l'email. Toi, tu relis et tu envoies."
      />

      <Card className="border-indigo-200 bg-indigo-50/50 dark:border-indigo-900 dark:bg-indigo-950/30">
        <p className="text-sm font-semibold">Pour {s.domain}</p>
        <label htmlFor="comp" className="mt-3 block text-sm text-zinc-700 dark:text-zinc-300">
          {hasCompetitors ? "Sites de ta niche déjà connus de l'agent :" : "Donne 1 à 3 sites de ta niche (concurrents, ou sites que tu admires). C'est le seul renseignement demandé."}
        </label>
        {s.competitors.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {s.competitors.map((c) => (
              <span key={c} className="rounded-full bg-white px-2.5 py-1 text-xs text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700">{c}</span>
            ))}
          </div>
        )}
        <input id="comp" value={compInput} onChange={(e) => setCompInput(e.target.value)} placeholder="ex : concurrent1.fr, concurrent2.com" className={`${inputCls} mt-2`} disabled={running} />
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {running ? (
            <Button variant="secondary" onClick={() => (stop.current = true)}>Arrêter</Button>
          ) : (
            <Button onClick={run} disabled={!hasCompetitors && (!provider || provider === "none")}>Lancer la recherche</Button>
          )}
          <span className="text-xs text-zinc-500">Durée : 1 à 3 minutes. Aucun email n&apos;est envoyé sans toi.</span>
        </div>
        {provider && provider !== "serper" && provider !== "brave" && (
          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
            Recherche web gratuite expérimentale (peu fiable, parfois bloquée). Pour trouver bien plus de sites, <Link href="/app/settings/" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">ajoute une clé de recherche</Link>.
          </p>
        )}
        {!running && (
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.removeItem(seenKey);
              } catch {
                /* stockage indisponible */
              }
              setLog([{ text: "Mémoire effacée : l'agent réanalysera tous les sites.", kind: "ok" }]);
            }}
            className="mt-2 text-xs text-zinc-500 underline hover:text-zinc-700"
          >
            Oublier les sites déjà analysés
          </button>
        )}
      </Card>

      {error && (
        <div className="mt-4">
          <Notice kind="error">{error}</Notice>
        </div>
      )}

      {(running || log.length > 0) && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold">{running ? "L'agent travaille…" : "Compte rendu"}</h2>
          <ul className="mt-3 space-y-1.5 text-sm" aria-live="polite">
            {log.map((l, i) => (
              <li key={i} className={l.kind === "ok" ? "font-medium text-emerald-700 dark:text-emerald-400" : l.kind === "warn" ? "text-amber-700 dark:text-amber-400" : "text-zinc-600 dark:text-zinc-400"}>
                {l.kind === "ok" ? "✓ " : l.kind === "warn" ? "! " : "→ "}
                {l.text}
              </li>
            ))}
            {running && <li className="text-zinc-400">…</li>}
          </ul>
          {running && <p className="mt-3 text-xs text-zinc-500">Garde cette page ouverte pendant l&apos;analyse (1 à 3 minutes).</p>}
        </Card>
      )}

      {summary && (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card className="!p-4 text-center"><p className="text-3xl font-bold tabular-nums">{summary.scanned}</p><p className="text-xs text-zinc-500">sites analysés</p></Card>
          <Card className="!p-4 text-center"><p className="text-3xl font-bold tabular-nums text-indigo-600">{summary.found}</p><p className="text-xs text-zinc-500">opportunités</p></Card>
          <Card className="!p-4 text-center"><p className="text-3xl font-bold tabular-nums">{summary.contacts}</p><p className="text-xs text-zinc-500">contacts trouvés</p></Card>
          <Card className="!p-4 text-center"><p className="text-3xl font-bold tabular-nums text-emerald-600">{summary.drafts}</p><p className="text-xs text-zinc-500">emails à valider</p></Card>
        </div>
      )}
      {summary && summary.drafts > 0 && (
        <div className="mt-4">
          <LinkButton href="/app/inbox/">Valider mes {summary.drafts} emails →</LinkButton>
        </div>
      )}

      {found.length > 0 && (
        <section className="mt-8" aria-labelledby="h-found">
          <h2 id="h-found" className="mb-3 text-lg font-semibold">
            Opportunités trouvées
          </h2>
          <div className="space-y-2">
            {found.map((f) => (
              <Card key={f.url} className="!p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <a href={f.url} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">
                        {hostOf(f.url)}
                      </a>
                      <Badge className={OPP_TYPES[f.type].style}>{OPP_TYPES[f.type].label}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{f.reason}</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-zinc-500">{f.score}/100</span>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {!running && log.length === 0 && (
        <Card className="mt-6">
          <h2 className="text-base font-semibold">Ce que fait l&apos;agent, étape par étape</h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
            <li>Il explore les sites de tes concurrents et repère les sites et pages de ressources de ta niche.</li>
            <li>Il lit chaque page candidate et mesure sa proximité avec ton sujet.</li>
            <li>Il identifie l&apos;angle : mention sans lien, page qui cite un concurrent, lien cassé, page de ressources, article invité.</li>
            <li>Il trouve l&apos;adresse du bon contact et rédige un email personnalisé en français.</li>
            <li>Il dépose les emails dans ta boîte d&apos;approbation. Rien n&apos;est envoyé sans ta validation.</li>
          </ol>
        </Card>
      )}
    </>
  );
}
