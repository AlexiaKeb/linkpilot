import { supabase } from "./supabase";
import { callTool } from "./api";
import { generateEmail } from "./templates";
import type { Profile } from "./templates";
import type { ContactsResult, EmailRow, OppType, Opportunity, Site } from "./types";
import { daysFromNow, domainOf, normalizeUrl, scoreFor } from "./types";

export async function insertOpportunity(
  siteId: string,
  p: { type: OppType; url: string; title?: string; reason?: string; contact_email?: string | null; score?: number },
): Promise<"ok" | "duplicate" | string> {
  const url = normalizeUrl(p.url);
  let domain: string;
  try {
    domain = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "URL invalide";
  }
  const { error } = await supabase.from("opportunities").insert({
    site_id: siteId,
    type: p.type,
    target_url: url,
    target_domain: domain,
    title: p.title?.trim() || null,
    reason: p.reason?.trim() || null,
    contact_email: p.contact_email || null,
    score: p.score ?? scoreFor(p.type, !!p.contact_email),
  });
  if (!error) return "ok";
  return error.code === "23505" ? "duplicate" : error.message;
}

/** Prépare l'email d'approche (étape 0) pour une opportunité, une seule fois. */
export async function prepareDraft(opp: Opportunity, site: Site, profile: Profile): Promise<"ok" | "exists" | string> {
  const { count } = await supabase.from("emails").select("id", { count: "exact", head: true }).eq("opportunity_id", opp.id).eq("step", 0);
  if ((count ?? 0) > 0) return "exists";
  const { subject, body } = generateEmail(opp, site, profile, 0);
  const { error } = await supabase.from("emails").insert({ opportunity_id: opp.id, step: 0, subject, body, status: "draft" });
  if (error) return error.message;
  if (opp.status === "new") await supabase.from("opportunities").update({ status: "drafted" }).eq("id", opp.id);
  return "ok";
}

/** Cherche l'email de contact de l'opportunité et l'enregistre. Renvoie un message lisible. */
export async function findContact(opp: Opportunity): Promise<{ email: string | null; message: string }> {
  const r = await callTool<ContactsResult>("find-contacts", { domain: opp.target_domain });
  const best = r.contacts.find((c) => c.sameDomain && c.score >= 35) ?? r.contacts[0];
  if (best) {
    // Un contact trouvé augmente les chances de +10, sans écraser le score déjà calculé.
    await supabase.from("opportunities").update({ contact_email: best.email, score: Math.min(100, opp.score + 10) }).eq("id", opp.id);
    return { email: best.email, message: `${best.email} (${best.kind})` };
  }
  return {
    email: null,
    message: r.hasContactForm ? "Aucun email public, mais un formulaire de contact existe sur le site." : r.mxValid ? "Aucun email public trouvé sur le site." : "Ce domaine ne semble pas pouvoir recevoir d'emails.",
  };
}

/** Marque un email comme envoyé et programme les relances à J+4 et J+9. */
export async function markSent(email: EmailRow): Promise<string | null> {
  const now = new Date().toISOString();
  const { error } = await supabase.from("emails").update({ status: "sent", sent_at: now }).eq("id", email.id);
  if (error) return error.message;
  const opp = email.opportunities;
  if (email.step === 0 && opp) {
    await supabase.from("opportunities").update({ status: "sent" }).eq("id", opp.id);
    const { count } = await supabase.from("emails").select("id", { count: "exact", head: true }).eq("opportunity_id", opp.id).gt("step", 0);
    if ((count ?? 0) === 0) {
      // Les relances sont pré-rédigées ; le nom de signature est repris de l'email d'origine.
      const sign = email.body.trim().split("\n").filter(Boolean).slice(-1)[0] ?? "";
      const name = /stop/i.test(sign) ? email.body.split("\n").filter(Boolean).slice(-2)[0] ?? "" : sign;
      const mk = (step: 1 | 2, days: number) => {
        const g = generateEmail(
          { type: opp.type, title: opp.title, target_url: opp.target_url, target_domain: opp.target_domain, reason: opp.reason, contact_name: opp.contact_name },
          { id: "", domain: "", name: null, description: null, niche: null, keywords: [], competitors: [], created_at: "" },
          { name: name.length < 40 ? name : "" },
          step,
          email.subject,
        );
        return { opportunity_id: opp.id, step, subject: g.subject, body: g.body, status: "draft", scheduled_at: daysFromNow(days) };
      };
      await supabase.from("emails").insert([mk(1, 4), mk(2, 9)]);
    }
  }
  return null;
}

export function gmailUrl(to: string, subject: string, body: string): string {
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
export function mailtoUrl(to: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export { domainOf };
