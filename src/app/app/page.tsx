"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppShell";
import { Badge, Card, EmptyState, LinkButton, PageHeader, Stat } from "@/components/ui";
import { OPP_TYPES, STATUSES, STATUS_LABEL, STATUS_STYLE, timeAgo } from "@/lib/types";
import type { OppStatus, OppType } from "@/lib/types";

type OppLite = {
  id: string;
  status: OppStatus;
  type: OppType;
  title: string | null;
  target_domain: string;
  contact_email: string | null;
  score: number;
  created_at: string;
};

const BAR: Record<OppStatus, string> = {
  new: "bg-zinc-400",
  drafted: "bg-indigo-500",
  approved: "bg-blue-500",
  sent: "bg-amber-500",
  replied: "bg-teal-500",
  won: "bg-emerald-500",
  rejected: "bg-red-400",
};

export default function Overview() {
  const { site, sites, pendingCount, profile } = useApp();
  const [opps, setOpps] = useState<OppLite[]>([]);
  const [links, setLinks] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!site) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      supabase
        .from("opportunities")
        .select("id,status,type,title,target_domain,contact_email,score,created_at")
        .eq("site_id", site.id)
        .order("created_at", { ascending: false })
        .limit(1000),
      supabase.from("links").select("id", { count: "exact", head: true }).eq("site_id", site.id).eq("status", "live"),
    ]).then(([o, l]) => {
      setOpps((o.data as OppLite[]) ?? []);
      setLinks(l.count ?? 0);
      setLoading(false);
    });
  }, [site]);

  if (sites.length === 0) {
    return (
      <>
        <PageHeader title="Bienvenue sur LinkPilot" subtitle="On commence par ajouter ton premier site." />
        <EmptyState
          title="Aucun site pour l'instant"
          text="Ajoute le site pour lequel tu veux obtenir des backlinks. LinkPilot l'analyse et prépare le terrain."
          action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>}
        />
      </>
    );
  }

  const count = (s: OppStatus) => opps.filter((o) => o.status === s).length;
  const contacted = opps.filter((o) => ["sent", "replied", "won"].includes(o.status)).length;
  const replied = opps.filter((o) => ["replied", "won"].includes(o.status)).length;
  const replyRate = contacted ? Math.round((replied / contacted) * 100) : 0;
  const noContact = opps.filter((o) => !o.contact_email && ["new", "drafted"].includes(o.status)).length;
  const toPrepare = opps.filter((o) => o.status === "new").length;

  const steps = [
    { done: sites.length > 0, label: "Ajouter mon site", href: "/app/sites/" },
    { done: !!site?.description, label: "Analyser mon site (SEO + mots-clés)", href: "/app/sites/" },
    { done: !!profile.name.trim(), label: "Renseigner mon nom pour signer les emails", href: "/app/settings/" },
    { done: opps.length > 0, label: "Ajouter mes premières opportunités", href: "/app/tools/" },
    { done: opps.some((o) => o.status !== "new" && o.status !== "rejected"), label: "Préparer mon premier email", href: "/app/opportunities/" },
    { done: links > 0, label: "Obtenir mon premier lien", href: "/app/links/" },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const actions: { text: string; href: string; cta: string }[] = [];
  if (pendingCount > 0) actions.push({ text: `${pendingCount} email${pendingCount > 1 ? "s" : ""} à valider`, href: "/app/inbox/", cta: "Ouvrir la boîte" });
  if (toPrepare > 0) actions.push({ text: `${toPrepare} opportunité${toPrepare > 1 ? "s" : ""} sans email préparé`, href: "/app/opportunities/", cta: "Préparer" });
  if (noContact > 0) actions.push({ text: `${noContact} opportunité${noContact > 1 ? "s" : ""} sans adresse de contact`, href: "/app/opportunities/", cta: "Trouver les contacts" });
  if (opps.length === 0) actions.push({ text: "Trouve tes premières opportunités avec les outils", href: "/app/tools/", cta: "Voir les outils" });

  const max = Math.max(1, ...STATUSES.map(count));

  return (
    <>
      <PageHeader title={site?.domain ?? "Vue d'ensemble"} subtitle="Ton avancement de netlinking en un coup d'œil." />

      <Link
        href="/app/agent/"
        className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-5 text-white shadow-sm transition-opacity hover:opacity-95"
      >
        <div>
          <p className="text-lg font-bold">Agent de prospection</p>
          <p className="text-sm text-indigo-100">Il explore ta niche, trouve les sites qui peuvent te lier et prépare les emails. Tu valides.</p>
        </div>
        <span className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-indigo-700">Lancer l&apos;agent →</span>
      </Link>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Opportunités" value={loading ? "…" : opps.length} hint={`${count("new")} à traiter`} />
        <Stat label="À valider" value={pendingCount} tone={pendingCount > 0 ? "warn" : "default"} hint="emails dans ta boîte" />
        <Stat label="Taux de réponse" value={contacted ? `${replyRate}%` : "—"} hint={`${contacted} contacté${contacted > 1 ? "s" : ""}`} />
        <Stat label="Liens obtenus" value={links} tone={links > 0 ? "good" : "default"} hint="en ligne et vérifiés" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <h2 className="text-base font-semibold">Ton tunnel d&apos;opportunités</h2>
          {opps.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Aucune opportunité pour l&apos;instant. Elles apparaîtront ici dès que tu en ajoutes.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {STATUSES.map((s) => (
                <li key={s} className="flex items-center gap-3 text-sm">
                  <span className="w-24 shrink-0 text-zinc-600 dark:text-zinc-400">{STATUS_LABEL[s]}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className={`h-full rounded-full ${BAR[s]}`} style={{ width: `${(count(s) / max) * 100}%` }} />
                  </div>
                  <span className="w-8 text-right font-semibold tabular-nums">{count(s)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <h2 className="text-base font-semibold">À faire maintenant</h2>
          {actions.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Tout est à jour. Beau travail !</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {actions.map((a) => (
                <li key={a.text} className="flex items-center justify-between gap-3 text-sm">
                  <span>{a.text}</span>
                  <Link href={a.href} className="shrink-0 font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
                    {a.cta} →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Pour démarrer</h2>
            <span className="text-sm text-zinc-500">
              {doneCount}/{steps.length}
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
            <div className="h-full rounded-full bg-indigo-600" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
          </div>
          <ul className="mt-4 space-y-2.5">
            {steps.map((s) => (
              <li key={s.label} className="flex items-center gap-3 text-sm">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs ${
                    s.done ? "bg-emerald-500 text-white" : "border border-zinc-300 dark:border-zinc-600"
                  }`}
                >
                  {s.done ? "✓" : ""}
                </span>
                <Link href={s.href} className={s.done ? "text-zinc-400 line-through" : "font-medium hover:underline"}>
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="text-base font-semibold">Dernières opportunités</h2>
          {opps.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">Rien pour l&apos;instant.</p>
          ) : (
            <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
              {opps.slice(0, 6).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{o.target_domain}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {OPP_TYPES[o.type].label} · {timeAgo(o.created_at)}
                    </p>
                  </div>
                  <Badge className={STATUS_STYLE[o.status]}>{STATUS_LABEL[o.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
