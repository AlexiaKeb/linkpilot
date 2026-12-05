// Logique pure de l'agent de prospection (sans API Deno) : testable avec Node.
import { extractLinks, rootDomain, sameSite, stripHtml } from "./lib.ts";
import type { Link } from "./lib.ts";

export type SiteCtx = {
  domain: string;
  name?: string | null;
  niche?: string | null;
  keywords?: string[];
  competitors?: string[];
};

export type AgentType = "unlinked_mention" | "competitor_gap" | "broken_link" | "resource_page" | "guest_post";

const BASE: Record<AgentType, number> = {
  unlinked_mention: 90,
  broken_link: 75,
  resource_page: 65,
  competitor_gap: 60,
  guest_post: 50,
};

// Sites qui ne donneront jamais de backlink éditorial à un petit site (réseaux, marketplaces, géants...).
const BLOCKED = [
  "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "youtube.com", "youtu.be", "tiktok.com",
  "pinterest.com", "pinterest.fr", "wikipedia.org", "bing.com", "yahoo.com", "duckduckgo.com", "reddit.com", "quora.com",
  "apple.com", "microsoft.com", "github.com", "wordpress.org", "wordpress.com", "medium.com", "shopify.com", "wix.com",
  "squarespace.com", "cloudflare.com", "t.co", "bit.ly", "goo.gl", "paypal.com", "stripe.com", "whatsapp.com",
  "telegram.org", "snapchat.com", "vimeo.com", "dailymotion.com", "trustpilot.com", "europa.eu", "leboncoin.fr",
  "cdiscount.com", "fnac.com", "archive.org", "amazon.com", "amazon.fr", "ebay.com", "ebay.fr", "aliexpress.com",
];
const BLOCKED_CONTAINS = ["google.", "blogspot.", "amazon.", "ebay.", "gouv.fr", ".gov", ".edu"];

export function isBlockedHost(host: string): boolean {
  const h = rootDomain(host);
  return BLOCKED.some((b) => h === b || h.endsWith("." + b)) || BLOCKED_CONTAINS.some((b) => h.includes(b));
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function siteTerms(site: SiteCtx): string[] {
  const raw = [...(site.keywords ?? []), ...(site.niche ?? "").split(/[\s,;]+/)];
  return [...new Set(raw.map(norm).filter((s) => s.length >= 4))].slice(0, 14);
}

const GENERIC_TERMS = new Set(["ecommerce", "e-commerce", "formation", "coaching", "consultant", "conseil", "agence", "marketing", "business", "entreprise", "digital", "site", "boutique", "services", "online", "france"].map(norm));

/** Proximité thématique entre une page et le site (0 à 1). Les mots génériques seuls ne suffisent jamais. */
export function relevance(text: string, title: string, site: SiteCtx): number {
  const terms = siteTerms(site);
  if (!terms.length) return 0.5;
  const t = norm(text), ti = norm(title);
  let hit = 0, tHit = 0, specific = 0;
  for (const w of terms) {
    const generic = GENERIC_TERMS.has(w);
    if (t.includes(w)) { hit += generic ? 0.4 : 1; if (!generic) specific++; }
    if (ti.includes(w) && !generic) tHit++;
  }
  // Il faut au moins 2 termes précis de la niche dans la page, sinon thématique trop éloignée.
  if (specific < 2) return Math.min(0.2, hit * 0.1);
  return Math.min(1, (hit / Math.min(terms.length, 8)) * 0.8 + (tHit > 0 ? 0.3 : 0));
}

export const RESOURCE_RE = /(ressource|resource|liens?-utiles|partenaire|outils|meilleur|best-|top-?\d|liste|guide|annuaire|recommand|s[ée]lection|favoris)/i;
const GUEST_RE = /(écrire pour nous|ecrire pour nous|devenir (contributeur|rédacteur|redacteur|auteur)|articles? invit[ée]s?|guest post|write for us|become a contributor|proposer un article|soumettre un article)/i;

export type Verdict =
  | { skip: true; why: string }
  | { skip: false; type: AgentType; score: number; reason: string; title: string; relevance: number; externalSample: Link[]; externalCount: number };

export function classifyPage(html: string, url: string, site: SiteCtx): Verdict {
  const host = new URL(url).hostname;
  if (isBlockedHost(host)) return { skip: true, why: "site généraliste" };
  if (sameSite(host, site.domain)) return { skip: true, why: "ton propre site" };

  const title = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const text = stripHtml(html);
  const words = text ? text.split(/\s+/).length : 0;
  if (words < 120) return { skip: true, why: "page trop courte" };

  const rel = relevance(text, title, site);
  if (rel < 0.3) return { skip: true, why: "thématique trop éloignée" };

  const links = extractLinks(html, url);
  const ext = links.filter((l) => {
    try { return !sameSite(new URL(l.href).hostname, host); } catch { return false; }
  });
  if (links.some((l) => { try { return sameSite(new URL(l.href).hostname, site.domain); } catch { return false; } })) {
    return { skip: true, why: "te cite déjà avec un lien" };
  }

  const comps = (site.competitors ?? []).map(rootDomain).filter(Boolean);
  const citedComps = [...new Set(
    ext.map((l) => { try { return new URL(l.href).hostname; } catch { return ""; } })
      .filter((h) => comps.some((c) => sameSite(h, c)))
      .map(rootDomain),
  )];

  const brand = (site.name || "").trim();
  const label = site.domain.split(".")[0];
  const needles = [brand, label].filter((s) => norm(s).length >= 5).map(norm);
  const nt = norm(text);
  const mention = needles.some((n) => nt.includes(n));

  const resourceLike = RESOURCE_RE.test(`${url} ${title}`) && ext.length >= 8;
  const guest = GUEST_RE.test(text);

  let type: AgentType | null = null;
  let reason = "";
  if (mention) { type = "unlinked_mention"; reason = `Mentionne « ${brand || label} » sans lien vers ton site`; }
  else if (citedComps.length) { type = "competitor_gap"; reason = `Cite ${citedComps.slice(0, 2).join(", ")} sans te citer`; }
  else if (resourceLike || (ext.length >= 15 && rel >= 0.5)) { type = "resource_page"; reason = `Page de ressources (${ext.length} liens externes) sur une thématique proche`; }
  else if (guest) { type = "guest_post"; reason = "Accepte les articles invités sur une thématique proche"; }
  else if (rel >= 0.5) { type = "guest_post"; reason = "Site très proche de ta niche : à contacter pour proposer un article, une interview ou un échange de ressources"; }
  if (!type) return { skip: true, why: "pas d'angle de lien clair" };

  return {
    skip: false,
    type,
    score: Math.round(BASE[type] * (0.55 + 0.45 * rel)),
    reason,
    title,
    relevance: Math.round(rel * 100) / 100,
    externalSample: ext.slice(0, 25),
    externalCount: ext.length,
  };
}

/** Liens sortants uniques (un par domaine) utiles pour explorer une niche à partir d'une page. */
export function outboundCandidates(html: string, url: string, site: SiteCtx) {
  const host = new URL(url).hostname;
  const seen = new Set<string>();
  const out: { url: string; domain: string; anchor: string }[] = [];
  for (const l of extractLinks(html, url)) {
    let h: string;
    try { h = new URL(l.href).hostname; } catch { continue; }
    const d = rootDomain(h);
    if (sameSite(h, host) || sameSite(h, site.domain) || isBlockedHost(h) || seen.has(d)) continue;
    seen.add(d);
    out.push({ url: l.href, domain: d, anchor: l.text });
    if (out.length >= 60) break;
  }
  return out;
}

/** Pages internes qui ressemblent à des pages de ressources / partenaires (pour explorer en profondeur). */
export function internalHints(html: string, url: string): string[] {
  const host = new URL(url).hostname;
  const out: string[] = [];
  for (const l of extractLinks(html, url)) {
    try {
      const u = new URL(l.href);
      if (sameSite(u.hostname, host) && RESOURCE_RE.test(u.pathname + " " + l.text) && !out.includes(l.href)) out.push(l.href);
    } catch { /* ignoré */ }
    if (out.length >= 3) break;
  }
  return out;
}

/** Requêtes de recherche : les pages qui citent les concurrents sont la meilleure piste (elles peuvent te citer aussi). */
export function planQueries(site: SiteCtx): string[] {
  const brand = (site.name || site.domain.split(".")[0]).trim();
  const kws = (site.keywords ?? []).slice(0, 4);
  const niche = (site.niche || kws.slice(0, 2).join(" ")).trim();
  const q: string[] = [];
  for (const c of (site.competitors ?? []).slice(0, 5)) q.push(`"${c}" -site:${c}`);
  q.push(`"${brand}" -site:${site.domain}`);
  if (niche) {
    q.push(`${niche} ressources utiles liens`);
    q.push(`meilleurs blogs ${niche}`);
    q.push(`${niche} "écrire pour nous" OR "article invité" OR "devenir contributeur"`);
  }
  for (const k of kws.slice(0, 2)) q.push(`${k} "ressources" OR "outils recommandés" OR "à lire"`);
  return [...new Set(q)].slice(0, 12);
}
