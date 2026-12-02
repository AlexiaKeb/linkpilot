export type Site = {
  id: string;
  domain: string;
  name: string | null;
  description: string | null;
  niche: string | null;
  keywords: string[];
  competitors: string[];
  created_at: string;
};

export type OppType = "unlinked_mention" | "broken_link" | "resource_page" | "competitor_gap" | "guest_post" | "pr";
export type OppStatus = "new" | "drafted" | "approved" | "sent" | "replied" | "won" | "rejected";

export type Opportunity = {
  id: string;
  site_id: string;
  type: OppType;
  target_url: string;
  target_domain: string;
  title: string | null;
  reason: string | null;
  score: number;
  contact_email: string | null;
  contact_name: string | null;
  status: OppStatus;
  created_at: string;
};

export type EmailRow = {
  id: string;
  opportunity_id: string;
  step: number;
  subject: string;
  body: string;
  status: "draft" | "approved" | "sent" | "failed" | "skipped";
  scheduled_at: string | null;
  sent_at: string | null;
  created_at: string;
  opportunities?: Opportunity;
};

export type LinkRow = {
  id: string;
  opportunity_id: string | null;
  site_id: string;
  source_url: string;
  anchor: string | null;
  status: "live" | "lost";
  verified_at: string;
  created_at: string;
};

export const OPP_TYPES: Record<OppType, { label: string; hint: string; base: number; style: string }> = {
  unlinked_mention: {
    label: "Mention sans lien",
    hint: "Un site parle de toi sans te lier : la plus facile à convertir.",
    base: 90,
    style: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  },
  broken_link: {
    label: "Lien cassé",
    hint: "Tu signales un lien mort et tu proposes ton contenu en remplacement.",
    base: 75,
    style: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  },
  resource_page: {
    label: "Page ressources",
    hint: "Une liste de ressources de ta niche où tu peux être ajouté.",
    base: 65,
    style: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  },
  competitor_gap: {
    label: "Lien d'un concurrent",
    hint: "Un site qui lie tes concurrents mais pas toi.",
    base: 60,
    style: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  },
  guest_post: {
    label: "Article invité",
    hint: "Tu proposes un article inédit à un site de ta thématique.",
    base: 50,
    style: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300",
  },
  pr: {
    label: "Relations presse",
    hint: "Un journaliste ou un média qui couvre ton sujet.",
    base: 45,
    style: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  },
};

export const STATUSES: OppStatus[] = ["new", "drafted", "approved", "sent", "replied", "won", "rejected"];

export const STATUS_LABEL: Record<OppStatus, string> = {
  new: "À traiter",
  drafted: "Email prêt",
  approved: "Validé",
  sent: "Envoyé",
  replied: "A répondu",
  won: "Lien obtenu",
  rejected: "Refusé",
};

export const STATUS_STYLE: Record<OppStatus, string> = {
  new: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  drafted: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300",
  approved: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  sent: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  replied: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300",
  won: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

// ---- Résultats des outils (backend lp-tools) ----
export type AuditCheck = { level: "ok" | "warn" | "error"; label: string; detail: string; points: number; max: number };
export type AuditResult = {
  url: string;
  title: string;
  description: string;
  siteName: string;
  h1s: string[];
  h2s: string[];
  lang: string;
  words: number;
  internalLinks: number;
  externalLinks: number;
  keywords: string[];
  score: number;
  checks: AuditCheck[];
};
export type BrokenItem = { url: string; anchor: string; status: number; state: string; reason: string };
export type BrokenResult = { page: { url: string; title: string }; checked: number; broken: BrokenItem[]; uncertain: BrokenItem[] };
export type ContactItem = { email: string; score: number; kind: string; sameDomain: boolean };
export type ContactsResult = {
  domain: string;
  mxValid: boolean;
  hasContactForm: boolean;
  pagesScanned: string[];
  contacts: ContactItem[];
};
export type VerifyResult = {
  ok: boolean;
  status: number;
  found: boolean;
  message: string;
  links: { href: string; anchor: string; nofollow: boolean; sponsored: boolean; ugc: boolean }[];
};

// ---- Helpers ----
export function domainOf(url: string): string {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : "https://" + url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function normalizeUrl(url: string): string {
  const s = url.trim();
  return /^https?:\/\//i.test(s) ? s : "https://" + s;
}

export function scoreFor(type: OppType, hasContact: boolean): number {
  return Math.min(100, OPP_TYPES[type].base + (hasContact ? 10 : 0));
}

export function daysFromNow(d: number): string {
  return new Date(Date.now() + d * 86_400_000).toISOString();
}

export function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
  return `il y a ${Math.floor(s / 86400)} j`;
}

export function isEmail(s: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim());
}
