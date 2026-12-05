"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppShell";
import { Badge, EmptyState, Icon, LinkButton } from "@/components/ui";
import { OPP_TYPES, STATUS_LABEL, STATUS_STYLE } from "@/lib/types";
import type { OppStatus, OppType } from "@/lib/types";

type OppLite = {
  id: string;
  status: OppStatus;
  type: OppType;
  title: string | null;
  target_domain: string;
  target_url: string;
  contact_email: string | null;
  score: number;
  created_at: string;
};

const panel = "rounded-2xl border border-zinc-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-zinc-800 dark:bg-zinc-900";

function Kpi({ icon, label, value, hint, tint }: { icon: string; label: string; value: string | number; hint: string; tint: string }) {
  return (
    <div className={`${panel} p-4 sm:p-5`}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-zinc-500">{label}</p>
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${tint}`}>
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-zinc-500">{hint}</p>
    </div>
  );
}

function ScorePill({ value }: { value: number }) {
  const c = value >= 75 ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : value >= 55 ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300";
  return <span className={`inline-flex h-8 min-w-[2.75rem] items-center justify-center rounded-lg px-2 text-sm font-bold tabular-nums ${c}`}>{value}</span>;
}

export default function Overview() {
  const { site, sites, pendingCount, profile, email } = useApp();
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
        .select("id,status,type,title,target_domain,target_url,contact_email,score,created_at")
        .eq("site_id", site.id)
        .order("score", { ascending: false })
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
      <EmptyState
        title="Bienvenue sur LinkPilot"
        text="Ajoute le site pour lequel tu veux obtenir des backlinks. L'agent s'occupe du reste."
        action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>}
      />
    );
  }

  const first = profile.name.trim() || email.split("@")[0];
  const found = opps.length;
  const toPrepare = opps.filter((o) => o.status === "new").length;
  const contacted = opps.filter((o) => ["sent", "replied", "won"].includes(o.status)).length;
  const replied = opps.filter((o) => ["replied", "won"].includes(o.status)).length;
  const won = Math.max(links, opps.filter((o) => o.status === "won").length);
  const top = opps.filter((o) => ["new", "drafted", "approved"].includes(o.status)).slice(0, 6);

  const next =
    found === 0
      ? { title: "Lance ta première recherche", text: "L'agent explore ta niche, trouve les sites qui peuvent te lier et rédige les emails. Tu n'as rien à préparer.", cta: "Trouver des backlinks", href: "/app/agent/" }
      : pendingCount > 0
        ? { title: `${pendingCount} email${pendingCount > 1 ? "s" : ""} t'attend${pendingCount > 1 ? "ent" : ""}`, text: "Relis, ajuste si besoin, puis envoie depuis ta messagerie en un clic.", cta: "Valider mes emails", href: "/app/inbox/" }
        : toPrepare > 0
          ? { title: `${toPrepare} site${toPrepare > 1 ? "s" : ""} à contacter`, text: "L'agent peut trouver chaque contact et rédiger les emails d'un seul coup.", cta: "Préparer les emails", href: "/app/opportunities/" }
          : contacted > 0
            ? { title: "Suis tes réponses", text: "Marque les réponses et les liens obtenus pour garder ton tableau à jour.", cta: "Voir mes sites trouvés", href: "/app/opportunities/" }
            : { title: "Relance une recherche", text: "De nouveaux sites sont repérés à chaque passage.", cta: "Trouver des backlinks", href: "/app/agent/" };

  const funnel = [
    { label: "Sites trouvés", value: found, bar: "bg-indigo-500" },
    { label: "Emails envoyés", value: contacted, bar: "bg-violet-500" },
    { label: "Réponses", value: replied, bar: "bg-fuchsia-500" },
    { label: "Liens obtenus", value: won, bar: "bg-emerald-500" },
  ];
  const max = Math.max(1, found);

  const todo = [
    { n: pendingCount, label: pendingCount > 1 ? "emails à valider" : "email à valider", href: "/app/inbox/", icon: "mail", tint: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" },
    { n: toPrepare, label: toPrepare > 1 ? "sites sans email" : "site sans email", href: "/app/opportunities/", icon: "target", tint: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
    { n: opps.filter((o) => o.status === "sent").length, label: opps.filter((o) => o.status === "sent").length > 1 ? "réponses attendues" : "réponse attendue", href: "/app/opportunities/", icon: "search", tint: "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" },
  ].filter((t) => t.n > 0);

  return (
    <div className="space-y-6">
      {/* Bandeau d'action */}
      <section aria-labelledby="hero" className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-lg shadow-indigo-500/20 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-fuchsia-300/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-sm font-medium text-indigo-100">
              Bonjour {first} <span className="mx-1.5 opacity-60">·</span>
              <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs">{site?.domain}</span>
            </p>
            <h1 id="hero" className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              {next.title}
            </h1>
            <p className="mt-2 text-sm text-indigo-100 sm:text-base">{next.text}</p>
            <Link href={next.href} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50">
              {next.cta} <span aria-hidden>→</span>
            </Link>
          </div>
          <div className="hidden rounded-2xl bg-white/10 px-6 py-4 text-center backdrop-blur sm:block">
            <p className="text-4xl font-bold tabular-nums">{loading ? "…" : won}</p>
            <p className="mt-1 text-xs text-indigo-100">lien{won > 1 ? "s" : ""} obtenu{won > 1 ? "s" : ""}</p>
          </div>
        </div>
      </section>

      {/* Chiffres clés */}
      <section aria-label="Chiffres clés" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Kpi icon="target" label="Sites trouvés" value={loading ? "…" : found} hint={`${toPrepare} à traiter`} tint="bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" />
        <Kpi icon="mail" label="À valider" value={pendingCount} hint="emails dans ta boîte" tint="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" />
        <Kpi icon="spark" label="Taux de réponse" value={contacted ? `${Math.round((replied / contacted) * 100)}%` : "—"} hint={`${contacted} contact${contacted > 1 ? "s" : ""} envoyé${contacted > 1 ? "s" : ""}`} tint="bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300" />
        <Kpi icon="link" label="Liens obtenus" value={won} hint="en ligne" tint="bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" />
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Meilleures pistes */}
        <section aria-labelledby="top" className={`${panel} p-5 lg:col-span-3`}>
          <div className="flex items-center justify-between">
            <h2 id="top" className="text-base font-semibold">Meilleures pistes à contacter</h2>
            <Link href="/app/opportunities/" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              Tout voir
            </Link>
          </div>
          {top.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-zinc-300 p-8 text-center dark:border-zinc-700">
              <p className="text-sm text-zinc-500">Aucune piste pour l&apos;instant.</p>
              <div className="mt-4 flex justify-center">
                <LinkButton href="/app/agent/">Lancer la recherche</LinkButton>
              </div>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
              {top.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-3">
                  <ScorePill value={o.score} />
                  <div className="min-w-0 flex-1">
                    <a href={o.target_url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-semibold hover:underline">
                      {o.target_domain}
                    </a>
                    <p className="truncate text-xs text-zinc-500">{o.title || OPP_TYPES[o.type].label}</p>
                  </div>
                  <Badge className={`hidden sm:inline-flex ${STATUS_STYLE[o.status]}`}>{STATUS_LABEL[o.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-6 lg:col-span-2">
          {/* À faire */}
          <section aria-labelledby="todo" className={`${panel} p-5`}>
            <h2 id="todo" className="text-base font-semibold">À faire</h2>
            {todo.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500">Rien d&apos;urgent. Lance une recherche pour alimenter ta liste.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {todo.map((t) => (
                  <li key={t.label}>
                    <Link href={t.href} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-zinc-50 dark:hover:bg-zinc-800">
                      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${t.tint}`}>
                        <Icon name={t.icon} className="h-4 w-4" />
                      </span>
                      <span className="flex-1 text-sm">
                        <span className="font-bold tabular-nums">{t.n}</span> {t.label}
                      </span>
                      <span aria-hidden className="text-zinc-400">→</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Entonnoir */}
          <section aria-labelledby="funnel" className={`${panel} p-5`}>
            <h2 id="funnel" className="text-base font-semibold">Ton entonnoir</h2>
            <ul className="mt-4 space-y-3.5">
              {funnel.map((f) => (
                <li key={f.label}>
                  <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="text-zinc-600 dark:text-zinc-400">{f.label}</span>
                    <span className="font-bold tabular-nums">{f.value}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div className={`h-full rounded-full ${f.bar}`} style={{ width: `${f.value === 0 ? 0 : Math.max(4, (f.value / max) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
