"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { callTool } from "@/lib/api";
import { useApp } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader, Stat, inputCls } from "@/components/ui";
import type { LinkRow, VerifyResult } from "@/lib/types";
import { domainOf, normalizeUrl } from "@/lib/types";

export default function LinksPage() {
  const { site } = useApp();
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [src, setSrc] = useState("");
  const [msg, setMsg] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const [details, setDetails] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!site) return;
    const { data, error } = await supabase.from("links").select("*").eq("site_id", site.id).order("created_at", { ascending: false });
    if (error) setMsg({ kind: "error", text: error.message });
    else setLinks((data as LinkRow[]) ?? []);
    setLoading(false);
  }, [site]);

  useEffect(() => {
    load();
  }, [load]);

  if (!site) {
    return <EmptyState title="Ajoute d'abord un site" text="Les liens obtenus sont rattachés à ton site." action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>} />;
  }

  async function verify(l: LinkRow) {
    if (!site) return;
    setBusy(l.id);
    try {
      const r = await callTool<VerifyResult>("verify-link", { url: l.source_url, domain: site.domain });
      const first = r.links[0];
      await supabase
        .from("links")
        .update({ status: r.found ? "live" : "lost", verified_at: new Date().toISOString(), anchor: first?.anchor || l.anchor })
        .eq("id", l.id);
      setDetails((d) => ({
        ...d,
        [l.id]: r.found ? `Lien en ligne${first?.nofollow ? " (nofollow)" : " (dofollow)"}` : r.message,
      }));
      await load();
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    }
    setBusy(null);
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!site) return;
    const { error } = await supabase.from("links").insert({ site_id: site.id, source_url: normalizeUrl(src) });
    if (error) setMsg({ kind: "error", text: error.message });
    else {
      setSrc("");
      setMsg({ kind: "success", text: "Lien ajouté. Lance la vérification pour confirmer qu'il est en ligne." });
      load();
    }
  }

  async function remove(l: LinkRow) {
    if (!confirm("Retirer ce lien de la liste ?")) return;
    await supabase.from("links").delete().eq("id", l.id);
    load();
  }

  async function verifyAll() {
    for (const l of links) await verify(l);
  }

  const live = links.filter((l) => l.status === "live").length;
  const lost = links.length - live;

  return (
    <>
      <PageHeader
        title="Liens obtenus"
        subtitle="Tous les backlinks que tu as décrochés. Vérifie régulièrement qu'ils sont toujours en ligne : un lien peut disparaître sans prévenir."
        action={links.length > 0 ? <Button variant="secondary" loading={busy !== null} onClick={verifyAll}>Tout vérifier</Button> : undefined}
      />

      <div className="grid grid-cols-3 gap-4">
        <Stat label="Total" value={links.length} />
        <Stat label="En ligne" value={live} tone={live > 0 ? "good" : "default"} />
        <Stat label="Perdus" value={lost} tone={lost > 0 ? "warn" : "default"} />
      </div>

      <Card className="mt-6">
        <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row">
          <input required value={src} onChange={(e) => setSrc(e.target.value)} placeholder="https://page-qui-te-lie.com/article" aria-label="Page qui contient ton lien" className={inputCls} />
          <Button type="submit">Ajouter un lien</Button>
        </form>
      </Card>

      {msg && (
        <div className="mt-4">
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}

      <div className="mt-6 space-y-3">
        {loading && <p className="text-sm text-zinc-500">Chargement…</p>}
        {!loading && links.length === 0 && <EmptyState title="Pas encore de lien" text="Ton premier backlink apparaîtra ici dès que tu le marqueras comme obtenu depuis une opportunité." />}
        {links.map((l) => (
          <Card key={l.id} className="!p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <a href={l.source_url} target="_blank" rel="noopener noreferrer" className="truncate font-semibold hover:underline">
                    {domainOf(l.source_url)}
                  </a>
                  <Badge className={l.status === "live" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}>
                    {l.status === "live" ? "En ligne" : "Perdu"}
                  </Badge>
                </div>
                <p className="truncate text-sm text-zinc-500">{l.source_url}</p>
                <p className="text-xs text-zinc-500">
                  {l.anchor ? `Texte du lien : « ${l.anchor} » · ` : ""}Vérifié le {new Date(l.verified_at).toLocaleDateString("fr-FR")}
                  {details[l.id] ? ` · ${details[l.id]}` : ""}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" loading={busy === l.id} onClick={() => verify(l)}>
                  Vérifier
                </Button>
                <Button size="sm" variant="danger" onClick={() => remove(l)}>
                  Retirer
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
