"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useApp } from "@/components/AppShell";
import { Badge, Button, Card, EmptyState, LinkButton, Notice, PageHeader, inputCls } from "@/components/ui";
import { gmailUrl, markSent, mailtoUrl } from "@/lib/opps";
import { hasPlaceholder } from "@/lib/templates";
import { OPP_TYPES, isEmail } from "@/lib/types";
import type { EmailRow } from "@/lib/types";

type Edit = { subject: string; body: string; to: string };
const STEP = ["Premier message", "Relance 1", "Relance 2"];

export default function InboxPage() {
  const { site, profile, refreshPending } = useApp();
  const [emails, setEmails] = useState<EmailRow[]>([]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!site) return;
    const { data, error } = await supabase
      .from("emails")
      .select("*, opportunities!inner(*)")
      .eq("opportunities.site_id", site.id)
      .order("created_at", { ascending: true });
    if (error) setMsg({ kind: "error", text: error.message });
    else {
      const rows = (data as EmailRow[]) ?? [];
      setEmails(rows);
      setEdits((prev) => {
        const next = { ...prev };
        for (const e of rows) if (!next[e.id]) next[e.id] = { subject: e.subject, body: e.body, to: e.opportunities?.contact_email ?? "" };
        return next;
      });
    }
    setLoading(false);
  }, [site]);

  useEffect(() => {
    load();
  }, [load]);

  if (!site) {
    return <EmptyState title="Ajoute d'abord un site" text="La boîte d'approbation rassemble les emails de ton site actif." action={<LinkButton href="/app/sites/">Ajouter mon site</LinkButton>} />;
  }

  const now = Date.now();
  const due = (e: EmailRow) => !e.scheduled_at || new Date(e.scheduled_at).getTime() <= now;
  const toReview = emails.filter((e) => e.status === "draft" && due(e));
  const upcoming = emails.filter((e) => e.status === "draft" && !due(e));
  const ready = emails.filter((e) => e.status === "approved");
  const sent = emails.filter((e) => e.status === "sent").slice(-8).reverse();

  const upd = (id: string, patch: Partial<Edit>) => setEdits((s) => ({ ...s, [id]: { ...s[id], ...patch } }));

  async function approve(e: EmailRow) {
    const ed = edits[e.id];
    if (!isEmail(ed.to)) return setMsg({ kind: "error", text: "Renseigne une adresse email valide pour le destinataire." });
    if (hasPlaceholder(ed.subject + ed.body)) return setMsg({ kind: "error", text: "Il reste un passage entre [crochets] à compléter avant de valider." });
    setBusy(e.id);
    const { error } = await supabase.from("emails").update({ subject: ed.subject, body: ed.body, status: "approved" }).eq("id", e.id);
    if (!error && e.opportunities) {
      await supabase.from("opportunities").update({ contact_email: ed.to.trim(), status: e.step === 0 ? "approved" : e.opportunities.status }).eq("id", e.opportunities.id);
    }
    setBusy(null);
    if (error) setMsg({ kind: "error", text: error.message });
    else {
      setMsg(null);
      await load();
      await refreshPending();
    }
  }

  async function skip(e: EmailRow) {
    await supabase.from("emails").update({ status: "skipped" }).eq("id", e.id);
    await load();
    await refreshPending();
  }

  async function sentIt(e: EmailRow) {
    setBusy(e.id);
    const err = await markSent(e);
    setBusy(null);
    if (err) setMsg({ kind: "error", text: err });
    else {
      setMsg({ kind: "success", text: e.step === 0 ? "Marqué comme envoyé. Deux relances (J+4 et J+9) ont été programmées." : "Relance marquée comme envoyée." });
      await load();
      await refreshPending();
    }
  }

  const days = (iso: string) => Math.max(1, Math.ceil((new Date(iso).getTime() - now) / 86_400_000));

  return (
    <>
      <PageHeader
        title="Boîte d'approbation"
        subtitle="Relis chaque email, corrige-le si besoin, puis valide. Tu l'envoies depuis ta propre messagerie : ta réputation d'expéditeur reste intacte."
      />

      {!profile.name.trim() && (
        <div className="mb-4">
          <Notice kind="info">
            Pense à renseigner ton nom dans les <a href="/app/settings/" className="font-semibold underline">Réglages</a> pour signer automatiquement tes emails.
          </Notice>
        </div>
      )}
      {msg && (
        <div className="mb-4">
          <Notice kind={msg.kind}>{msg.text}</Notice>
        </div>
      )}
      {loading && <p className="text-sm text-zinc-500">Chargement…</p>}

      <section aria-labelledby="h-review">
        <h2 id="h-review" className="mb-3 text-lg font-semibold">
          À valider ({toReview.length})
        </h2>
        {!loading && toReview.length === 0 && (
          <EmptyState title="Rien à valider" text="Prépare un email depuis une opportunité : il apparaîtra ici pour relecture." action={<LinkButton href="/app/opportunities/" variant="secondary">Voir les opportunités</LinkButton>} />
        )}
        <div className="space-y-4">
          {toReview.map((e) => {
            const ed = edits[e.id] ?? { subject: e.subject, body: e.body, to: "" };
            const placeholder = hasPlaceholder(ed.subject + ed.body);
            return (
              <Card key={e.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{e.opportunities?.target_domain}</span>
                  {e.opportunities && <Badge className={OPP_TYPES[e.opportunities.type].style}>{OPP_TYPES[e.opportunities.type].label}</Badge>}
                  <Badge className="bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">{STEP[e.step]}</Badge>
                </div>
                <div className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Destinataire</label>
                    <input value={ed.to} onChange={(x) => upd(e.id, { to: x.target.value })} placeholder="contact@site.com" type="email" className={inputCls} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Objet</label>
                    <input value={ed.subject} onChange={(x) => upd(e.id, { subject: x.target.value })} className={inputCls} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Message</label>
                    <textarea rows={11} value={ed.body} onChange={(x) => upd(e.id, { body: x.target.value })} className={`${inputCls} font-sans leading-relaxed`} />
                  </div>
                </div>
                {placeholder && <p className="mt-2 text-xs font-medium text-amber-700 dark:text-amber-400">Complète le passage entre [crochets] pour pouvoir valider.</p>}
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button loading={busy === e.id} disabled={placeholder} onClick={() => approve(e)}>
                    Valider cet email
                  </Button>
                  <Button variant="ghost" onClick={() => skip(e)}>
                    Passer
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="h-ready" className="mt-10">
        <h2 id="h-ready" className="mb-3 text-lg font-semibold">
          Prêts à envoyer ({ready.length})
        </h2>
        {ready.length === 0 && <p className="text-sm text-zinc-500">Les emails validés apparaissent ici, prêts à partir.</p>}
        <div className="space-y-3">
          {ready.map((e) => {
            const to = e.opportunities?.contact_email ?? "";
            return (
              <Card key={e.id} className="!p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{e.subject}</p>
                    <p className="truncate text-sm text-zinc-500">
                      À {to} · {STEP[e.step]}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a href={gmailUrl(to, e.subject, e.body)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500">
                      Ouvrir dans Gmail
                    </a>
                    <a href={mailtoUrl(to, e.subject, e.body)} className="inline-flex items-center rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
                      Autre messagerie
                    </a>
                    <Button size="sm" variant="secondary" onClick={() => navigator.clipboard?.writeText(`${e.subject}\n\n${e.body}`)}>
                      Copier
                    </Button>
                    <Button size="sm" loading={busy === e.id} onClick={() => sentIt(e)}>
                      C&apos;est envoyé ✓
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {upcoming.length > 0 && (
        <section aria-labelledby="h-up" className="mt-10">
          <h2 id="h-up" className="mb-3 text-lg font-semibold">
            Relances programmées ({upcoming.length})
          </h2>
          <Card className="!p-0">
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {upcoming.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="truncate">
                    {e.opportunities?.target_domain} · {STEP[e.step]}
                  </span>
                  <span className="shrink-0 text-zinc-500">dans {days(e.scheduled_at!)} j</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {sent.length > 0 && (
        <section aria-labelledby="h-sent" className="mt-10">
          <h2 id="h-sent" className="mb-3 text-lg font-semibold">
            Derniers envois
          </h2>
          <Card className="!p-0">
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {sent.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="truncate">
                    {e.opportunities?.target_domain} · {STEP[e.step]}
                  </span>
                  <span className="shrink-0 text-zinc-500">{e.sent_at ? new Date(e.sent_at).toLocaleDateString("fr-FR") : ""}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </>
  );
}
