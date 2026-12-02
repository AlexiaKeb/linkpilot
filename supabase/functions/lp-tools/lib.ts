// Logique pure (sans API Deno) : testable localement avec Node.

export function isPrivateIp(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v.includes(":")) {
    if (v === "::1" || v === "::" || v.startsWith("::ffff:")) return true;
    return /^(fc|fd|fe8|fe9|fea|feb)/.test(v);
  }
  const p = v.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0)
  );
}

/** Valide et normalise une URL cible. Refuse tout ce qui n'est pas un site public classique. */
export function parseTarget(raw: string): URL {
  let s = String(raw ?? "").trim();
  if (!s) throw new Error("URL manquante");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Error("URL invalide");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Protocole non autorisé");
  if (u.username || u.password) throw new Error("URL non autorisée");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("Port non autorisé");
  const h = u.hostname.toLowerCase();
  if (
    h.startsWith("[") || h.includes(":") || /^\d+(\.\d+){3}$/.test(h) ||
    h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")
  ) {
    throw new Error("Adresse non autorisée");
  }
  return u;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ",
  "&eacute;": "é", "&egrave;": "è", "&agrave;": "à", "&ecirc;": "ê", "&ccedil;": "ç", "&rsquo;": "’",
};
export function decodeEntities(s: string): string {
  return s
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|eacute|egrave|agrave|ecirc|ccedil|rsquo|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  ).replace(/\s+/g, " ").trim();
}

export function getAttr(attrs: string, name: string): string | null {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : null;
}

function metaContent(html: string, key: "name" | "property", value: string): string | null {
  for (const m of html.matchAll(/<meta\s+([^>]*?)\/?>/gi)) {
    const attrs = m[1];
    if ((getAttr(attrs, key) ?? "").toLowerCase() === value) return getAttr(attrs, "content");
  }
  return null;
}

export type Link = { href: string; text: string; rel: string };

export function extractLinks(html: string, base: string): Link[] {
  const out: Link[] = [];
  for (const m of html.matchAll(/<a\s+([^>]*?)>([\s\S]*?)<\/a>/gi)) {
    const href = getAttr(m[1], "href");
    if (!href || /^(#|mailto:|tel:|javascript:|data:)/i.test(href.trim())) continue;
    try {
      const abs = new URL(href.trim(), base);
      if (abs.protocol !== "http:" && abs.protocol !== "https:") continue;
      abs.hash = "";
      out.push({ href: abs.toString(), text: stripHtml(m[2]).slice(0, 120), rel: (getAttr(m[1], "rel") ?? "").toLowerCase() });
    } catch { /* lien invalide ignoré */ }
  }
  return out;
}

export function rootDomain(host: string): string {
  return host.toLowerCase().replace(/^www\./, "");
}

export function sameSite(hostA: string, hostB: string): boolean {
  const a = rootDomain(hostA), b = rootDomain(hostB);
  return a === b || a.endsWith("." + b) || b.endsWith("." + a);
}

const STOP = new Set(
  ("le la les un une des du de d l et ou en au aux à a pour par sur dans avec sans sous ce cet cette ces se sa son ses leur leurs nos notre vos votre vous nous je tu il elle on ils elles que qui quoi dont où est sont être avoir plus pas ne ni mais donc or car si y très tout tous toute toutes comme aussi fait faire peut cette entre vers chez the and of to in for with is are on your you our this that from have more").split(" "),
);

export function topKeywords(text: string, n = 10): string[] {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-zàâäçéèêëîïôöùûüÿœ]{4,}/g) ?? [];
  for (const w of words) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

export type Check = { level: "ok" | "warn" | "error"; label: string; detail: string; points: number; max: number };

export function analyzeHtml(html: string, finalUrl: string) {
  const u = new URL(finalUrl);
  const title = stripHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const description = (metaContent(html, "name", "description") ?? "").trim();
  const robotsMeta = (metaContent(html, "name", "robots") ?? "").toLowerCase();
  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => stripHtml(m[1])).filter(Boolean);
  const h2s = [...html.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => stripHtml(m[1])).filter(Boolean).slice(0, 8);
  const lang = html.match(/<html[^>]*\slang\s*=\s*["']?([a-zA-Z-]+)/i)?.[1] ?? "";
  const canonical = [...html.matchAll(/<link\s+([^>]*?)\/?>/gi)]
    .map((m) => m[1]).find((a) => (getAttr(a, "rel") ?? "").toLowerCase() === "canonical");
  const hasViewport = metaContent(html, "name", "viewport") !== null;
  const imgs = [...html.matchAll(/<img\s+([^>]*?)\/?>/gi)].map((m) => m[1]);
  const imgsNoAlt = imgs.filter((a) => getAttr(a, "alt") === null).length;
  const hasSchema = /application\/ld\+json/i.test(html);
  const text = stripHtml(html);
  const words = text ? text.split(/\s+/).length : 0;
  const links = extractLinks(html, finalUrl);
  const external = links.filter((l) => !sameSite(new URL(l.href).hostname, u.hostname));
  const ogName = metaContent(html, "property", "og:site_name");

  const checks: Check[] = [];
  const add = (level: Check["level"], label: string, detail: string, points: number, max: number) =>
    checks.push({ level, label, detail, points, max });

  if (!title) add("error", "Balise title", "Aucune balise <title> : Google choisira un titre à ta place.", 0, 20);
  else if (title.length < 30 || title.length > 65) add("warn", "Balise title", `${title.length} caractères. Vise 30 à 60 pour éviter la troncature.`, 10, 20);
  else add("ok", "Balise title", `${title.length} caractères, longueur idéale.`, 20, 20);

  if (!description) add("error", "Meta description", "Absente : ton extrait dans Google sera généré au hasard.", 0, 15);
  else if (description.length < 70 || description.length > 165) add("warn", "Meta description", `${description.length} caractères. Vise 120 à 160.`, 8, 15);
  else add("ok", "Meta description", `${description.length} caractères, longueur idéale.`, 15, 15);

  if (h1s.length === 0) add("error", "Titre H1", "Aucun H1 : la page n'a pas de titre principal clair.", 0, 15);
  else if (h1s.length > 1) add("warn", "Titre H1", `${h1s.length} H1 détectés. Garde un seul titre principal.`, 8, 15);
  else add("ok", "Titre H1", `Un seul H1 : « ${h1s[0].slice(0, 70)} ».`, 15, 15);

  if (u.protocol === "https:") add("ok", "HTTPS", "Le site est sécurisé.", 10, 10);
  else add("error", "HTTPS", "Le site n'est pas en HTTPS : pénalisant pour le SEO et la confiance.", 0, 10);

  if (canonical) add("ok", "URL canonique", "Présente.", 5, 5);
  else add("warn", "URL canonique", "Absente : risque de contenu dupliqué.", 0, 5);

  if (lang) add("ok", "Langue de la page", `Déclarée : ${lang}.`, 5, 5);
  else add("warn", "Langue de la page", "Attribut lang manquant sur <html>.", 0, 5);

  if (hasViewport) add("ok", "Affichage mobile", "Balise viewport présente.", 5, 5);
  else add("error", "Affichage mobile", "Pas de balise viewport : page probablement mal affichée sur mobile.", 0, 5);

  if (imgs.length === 0) add("ok", "Images", "Aucune image à vérifier.", 10, 10);
  else if (imgsNoAlt === 0) add("ok", "Images", `${imgs.length} images, toutes avec texte alternatif.`, 10, 10);
  else add("warn", "Images", `${imgsNoAlt} image(s) sur ${imgs.length} sans texte alternatif (alt).`, Math.round(10 * (1 - imgsNoAlt / imgs.length)), 10);

  if (hasSchema) add("ok", "Données structurées", "JSON-LD détecté.", 5, 5);
  else add("warn", "Données structurées", "Aucune donnée structurée (schema.org) : opportunité de résultats enrichis.", 0, 5);

  if (words >= 300) add("ok", "Contenu", `Environ ${words} mots.`, 10, 10);
  else add("warn", "Contenu", `Seulement ~${words} mots. Les pages riches (300+) se positionnent mieux.`, Math.round(10 * Math.min(1, words / 300)), 10);

  if (robotsMeta.includes("noindex")) add("error", "Indexation", "La page est en noindex : Google ne l'indexera pas.", 0, 0);

  const score = Math.max(0, Math.min(100, checks.reduce((s, c) => s + c.points, 0)));
  return {
    url: finalUrl,
    title,
    description,
    siteName: ogName || title.split(/[|\-–—:·]/)[0].trim(),
    h1s,
    h2s,
    lang,
    words,
    internalLinks: links.length - external.length,
    externalLinks: external.length,
    keywords: topKeywords(text, 10),
    score,
    checks,
  };
}

const JUNK_EMAIL = /(noreply|no-reply|donotreply|do-not-reply|sentry|wixpress|example\.|@2x|\.png|\.jpg|\.jpeg|\.gif|\.svg|\.webp|\.css|\.js$|u003e|@sentry|@domain\.|votre@|email@email)/i;

export function extractEmails(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/mailto:([^"'?>\s]+)/gi)) found.add(decodeEntities(decodeURIComponent(m[1])).toLowerCase());
  for (const m of stripHtml(html).matchAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi)) found.add(m[0].toLowerCase());
  return [...found].filter((e) => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e) && !JUNK_EMAIL.test(e));
}

const ROLE_SCORE: [RegExp, number, string][] = [
  [/^(redaction|redac|editor|editorial|edition|presse|press|journal|blog|contenu|content)/, 95, "Rédaction"],
  [/^(partenariat|partenaires?|partnership|partners?|collab|collaboration|marketing|seo|netlinking)/, 90, "Partenariats"],
  [/^(contact|hello|bonjour|salut|team|equipe|hi)/, 70, "Contact général"],
  [/^(info|infos|information|accueil|bureau|office)/, 55, "Info"],
  [/^(support|aide|help|service|sav|commercial|sales|vente)/, 35, "Service"],
  [/^(admin|webmaster|postmaster|abuse|hostmaster|privacy|rgpd|dpo|legal|compta|billing)/, 10, "Technique / légal"],
];

export function rankEmails(emails: string[], domain: string) {
  const d = rootDomain(domain);
  return emails
    .map((email) => {
      const [local, host] = email.split("@");
      const role = ROLE_SCORE.find(([re]) => re.test(local));
      const sameDomain = sameSite(host, d);
      const personal = !role && /^[a-z]+([._-][a-z]+)?$/.test(local);
      let score = role ? role[1] : personal ? 80 : 45;
      if (!sameDomain) score -= 40;
      return { email, score: Math.max(0, score), kind: role ? role[2] : personal ? "Personne" : "Autre", sameDomain };
    })
    .sort((a, b) => b.score - a.score);
}

/** Cherche, dans une page, les liens pointant vers `domain`. */
export function findLinksTo(html: string, pageUrl: string, domain: string) {
  const d = rootDomain(domain);
  return extractLinks(html, pageUrl)
    .filter((l) => { try { return sameSite(new URL(l.href).hostname, d); } catch { return false; } })
    .map((l) => ({
      href: l.href,
      anchor: l.text,
      nofollow: /nofollow/.test(l.rel),
      sponsored: /sponsored/.test(l.rel),
      ugc: /\bugc\b/.test(l.rel),
    }));
}
