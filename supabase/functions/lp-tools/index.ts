import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  analyzeHtml, extractEmails, extractLinks, findLinksTo, isPrivateIp, parseTarget, rankEmails, rootDomain,
  sameSite, stripHtml,
} from "./lib.ts";
import { classifyPage, internalHints, isBlockedHost, outboundCandidates, planQueries } from "./agent.ts";
import type { SiteCtx } from "./agent.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const UA = "Mozilla/5.0 (compatible; LinkPilotBot/1.0)";
const MAX_BYTES = 1_500_000;

// Limite simple par utilisateur (en mémoire, par instance) : 200 requêtes / 10 min (un run d'agent en utilise ~60).
const hits = new Map<string, number[]>();
function rateLimited(uid: string) {
  const now = Date.now();
  const arr = (hits.get(uid) ?? []).filter((t) => now - t < 600_000);
  arr.push(now);
  hits.set(uid, arr);
  return arr.length > 200;
}

async function assertPublicHost(host: string) {
  const ips: string[] = [];
  for (const t of ["A", "AAAA"] as const) {
    try { ips.push(...(await Deno.resolveDns(host, t))); } catch { /* pas d'enregistrement de ce type */ }
  }
  if (!ips.length) throw new Error("Domaine introuvable (DNS)");
  if (ips.some(isPrivateIp)) throw new Error("Adresse non autorisée");
}

async function readCapped(res: Response, max = MAX_BYTES): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < max) {
    const { done, value } = await reader.read();
    if (done || !value) break;
    chunks.push(value);
    total += value.length;
  }
  try { await reader.cancel(); } catch { /* ignoré */ }
  const all = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder("utf-8", { fatal: false }).decode(all);
}

/** fetch sécurisé : revalide chaque redirection, timeout, taille plafonnée. */
async function safeFetch(raw: string, opts: { method?: string; timeoutMs?: number; body?: boolean } = {}) {
  let url = parseTarget(raw);
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicHost(url.hostname);
    const res = await fetch(url, {
      method: opts.method ?? "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", "Accept-Language": "fr,en;q=0.7" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      try { await res.body?.cancel(); } catch { /* ignoré */ }
      url = parseTarget(new URL(res.headers.get("location")!, url).toString());
      continue;
    }
    const type = res.headers.get("content-type") ?? "";
    const html = opts.body !== false && /text\/html|xhtml|text\/plain|xml/i.test(type) ? await readCapped(res) : (await res.body?.cancel().catch(() => {}), "");
    return { status: res.status, finalUrl: url.toString(), html, type };
  }
  throw new Error("Trop de redirections");
}

async function mapPool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

async function actionAnalyze(url: string) {
  const r = await safeFetch(url);
  if (r.status >= 400) throw new Error(`La page répond avec une erreur ${r.status}`);
  if (!r.html) throw new Error("La page n'est pas une page HTML lisible");
  return analyzeHtml(r.html, r.finalUrl);
}

async function actionBrokenLinks(url: string) {
  const page = await safeFetch(url);
  if (page.status >= 400) throw new Error(`La page répond avec une erreur ${page.status}`);
  const pageHost = new URL(page.finalUrl).hostname;
  const seen = new Set<string>();
  const ext = extractLinks(page.html, page.finalUrl).filter((l) => {
    const h = new URL(l.href).hostname;
    if (sameSite(h, pageHost) || seen.has(l.href)) return false;
    seen.add(l.href);
    return true;
  }).slice(0, 40);

  const results = await mapPool(ext, 8, async (l) => {
    try {
      let r = await safeFetch(l.href, { method: "HEAD", timeoutMs: 6000, body: false });
      if ([403, 405, 501].includes(r.status)) r = await safeFetch(l.href, { method: "GET", timeoutMs: 6000, body: false });
      const broken = r.status === 404 || r.status === 410 || r.status >= 500;
      const uncertain = [401, 403, 429, 999].includes(r.status);
      return { url: l.href, anchor: l.text, status: r.status, state: broken ? "broken" : uncertain ? "uncertain" : "ok", reason: "" };
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      const dead = /DNS|introuvable/i.test(msg);
      return { url: l.href, anchor: l.text, status: 0, state: dead ? "broken" : "uncertain", reason: dead ? "Domaine inexistant" : "Pas de réponse" };
    }
  });
  return {
    page: { url: page.finalUrl, title: stripHtml(page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") },
    checked: results.length,
    broken: results.filter((r) => r.state === "broken"),
    uncertain: results.filter((r) => r.state === "uncertain"),
  };
}

async function actionContacts(domainRaw: string) {
  const base = parseTarget(domainRaw);
  const domain = rootDomain(base.hostname);
  const paths = ["/", "/contact", "/contact/", "/contactez-nous", "/nous-contacter", "/a-propos", "/about", "/mentions-legales", "/equipe"];
  const emails = new Set<string>();
  const pages: string[] = [];
  let hasForm = false;
  await mapPool(paths, 4, async (p) => {
    try {
      const r = await safeFetch(new URL(p, base.origin).toString(), { timeoutMs: 6000 });
      if (r.status < 400 && r.html) {
        pages.push(r.finalUrl);
        extractEmails(r.html).forEach((e) => emails.add(e));
        if (/<form[\s>]/i.test(r.html) && /contact|message|email/i.test(r.html) && p !== "/") hasForm = true;
      }
    } catch { /* page non joignable : on continue */ }
  });
  let mx = false;
  try { mx = (await Deno.resolveDns(domain, "MX")).length > 0; } catch { /* pas de MX */ }
  return { domain, mxValid: mx, hasContactForm: hasForm, pagesScanned: [...new Set(pages)], contacts: rankEmails([...emails], domain).slice(0, 12) };
}

async function actionVerifyLink(url: string, domain: string) {
  const r = await safeFetch(url);
  if (r.status >= 400) return { ok: false, status: r.status, found: false, links: [], message: `La page répond avec une erreur ${r.status}` };
  const links = findLinksTo(r.html, r.finalUrl, domain);
  return { ok: true, status: r.status, found: links.length > 0, links, message: links.length ? "Lien trouvé." : "Aucun lien vers ton site sur cette page." };
}

// ---------- Agent de prospection ----------

type SearchCfg = { provider: "serper" | "brave" | "ddg"; key: string };

/** Clé de recherche : d'abord celle enregistrée par l'utilisatrice (Réglages), sinon le secret serveur. */
async function getSearchCfg(sb: ReturnType<typeof createClient>): Promise<SearchCfg | null> {
  try {
    const { data } = await sb.from("user_settings").select("search_provider,search_key").maybeSingle();
    if (data?.search_key && (data.search_provider === "serper" || data.search_provider === "brave")) {
      return { provider: data.search_provider, key: data.search_key };
    }
  } catch { /* table absente ou illisible : on continue */ }
  const env = Deno.env.get("BRAVE_API_KEY");
  // Sans clé : recherche gratuite expérimentale (DuckDuckGo), best-effort.
  return env ? { provider: "brave", key: env } : { provider: "ddg", key: "" };
}

function decodeDdgHref(href: string): string | null {
  try {
    const u = new URL(href.startsWith("//") ? "https:" + href : href, "https://duckduckgo.com");
    const real = u.searchParams.get("uddg");
    const out = real ?? (u.hostname.endsWith("duckduckgo.com") ? null : u.toString());
    return out && /^https?:\/\//i.test(out) ? out : null;
  } catch { return null; }
}

async function searchDdg(q: string) {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      "Accept-Language": "fr-FR,fr;q=0.9",
    },
    body: new URLSearchParams({ q, kl: "fr-fr" }).toString(),
    signal: AbortSignal.timeout(10000),
  });
  const html = await res.text();
  if (res.status === 202 || /anomaly|challenge-form|unusual traffic/i.test(html) && !/result__a/.test(html)) {
    throw new Error("La recherche gratuite est bloquée pour l'instant. Ajoute une clé de recherche dans Réglages (2 minutes).");
  }
  const out: { url: string; title: string; snippet: string }[] = [];
  for (const m of html.matchAll(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = decodeDdgHref(m[1].replace(/&amp;/g, "&"));
    if (url) out.push({ url, title: stripHtml(m[2]), snippet: "" });
    if (out.length >= 15) break;
  }
  return out;
}

async function actionAgentSeeds(site: SiteCtx, cfg: SearchCfg | null) {
  const seeds = (site.competitors ?? []).map((c) => `https://${c}/`).slice(0, 6);
  return { provider: cfg?.provider ?? "none", seeds, queries: cfg ? planQueries(site).slice(0, cfg.provider === "ddg" ? 8 : 12) : [] };
}

async function actionAgentSearch(query: string, cfg: SearchCfg | null) {
  if (!cfg) throw new Error("Aucun moteur de recherche configuré");
  const q = String(query ?? "").slice(0, 300);
  let raw: { url: string; title: string; snippet: string }[] = [];
  if (cfg.provider === "ddg") {
    raw = await searchDdg(q);
  } else if (cfg.provider === "serper") {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": cfg.key, "Content-Type": "application/json" },
      body: JSON.stringify({ q, gl: "fr", hl: "fr", num: 10 }),
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403) throw new Error("Clé de recherche refusée : vérifie-la dans Réglages.");
    if (!res.ok) throw new Error(`Le moteur de recherche a répondu ${res.status}`);
    const data = await res.json();
    raw = (data?.organic ?? []).map((r: { link: string; title: string; snippet?: string }) => ({ url: r.link, title: r.title, snippet: r.snippet ?? "" }));
  } else {
    const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=15&country=fr&search_lang=fr`, {
      headers: { Accept: "application/json", "X-Subscription-Token": cfg.key },
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401 || res.status === 403 || res.status === 422) throw new Error("Clé de recherche refusée : vérifie-la dans Réglages.");
    if (!res.ok) throw new Error(`Le moteur de recherche a répondu ${res.status}`);
    const data = await res.json();
    raw = (data?.web?.results ?? []).map((r: { url: string; title: string; description?: string }) => ({ url: r.url, title: r.title, snippet: r.description ?? "" }));
  }
  return { results: raw.filter((r) => { try { return !isBlockedHost(new URL(r.url).hostname); } catch { return false; } }) };
}

async function actionAgentDiscover(url: string, site: SiteCtx) {
  const r = await safeFetch(url, { timeoutMs: 7000 });
  if (r.status >= 400 || !r.html) return { url: r.finalUrl, outbound: [], hints: [] };
  return { url: r.finalUrl, outbound: outboundCandidates(r.html, r.finalUrl, site), hints: internalHints(r.html, r.finalUrl) };
}

async function actionAgentQualify(url: string, site: SiteCtx) {
  const r = await safeFetch(url, { timeoutMs: 8000 });
  if (r.status >= 400 || !r.html) return { skip: true, why: `page inaccessible (${r.status})`, url: r.finalUrl };
  const v = classifyPage(r.html, r.finalUrl, site);
  if (v.skip) return { ...v, url: r.finalUrl };

  // Sur une page de ressources, on cherche des liens morts : c'est l'angle le plus efficace.
  if (v.type === "resource_page" || v.type === "competitor_gap") {
    const pageHost = new URL(r.finalUrl).hostname;
    const checks = await mapPool(v.externalSample.slice(0, 20), 8, async (l) => {
      try {
        if (isBlockedHost(new URL(l.href).hostname)) return null;
        let x = await safeFetch(l.href, { method: "HEAD", timeoutMs: 5000, body: false });
        if ([403, 405, 501].includes(x.status)) x = await safeFetch(l.href, { method: "GET", timeoutMs: 5000, body: false });
        return x.status === 404 || x.status === 410 ? { url: l.href, status: x.status } : null;
      } catch (e) {
        return /DNS|introuvable/i.test(String((e as Error).message)) && !sameSite(new URL(l.href).hostname, pageHost) ? { url: l.href, status: 0 } : null;
      }
    });
    const dead = checks.filter(Boolean) as { url: string; status: number }[];
    if (dead.length && v.type === "resource_page") {
      return {
        skip: false, type: "broken_link", url: r.finalUrl, title: v.title, relevance: v.relevance,
        score: Math.min(100, v.score + 10),
        reason: `${dead.length} lien${dead.length > 1 ? "s" : ""} cassé${dead.length > 1 ? "s" : ""} sur cette page, par exemple ${dead[0].url}`,
      };
    }
    if (dead.length) v.reason += ` · ${dead.length} lien(s) cassé(s) en plus`;
  }
  return { skip: false, type: v.type, url: r.finalUrl, title: v.title, score: v.score, reason: v.reason, relevance: v.relevance };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return json({ error: "Connecte-toi pour utiliser les outils." }, 401);
    if (rateLimited(user.id)) return json({ error: "Trop de requêtes, réessaie dans quelques minutes." }, 429);

    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "analyze": return json(await actionAnalyze(body.url));
      case "broken-links": return json(await actionBrokenLinks(body.url));
      case "find-contacts": return json(await actionContacts(body.domain));
      case "verify-link": return json(await actionVerifyLink(body.url, body.domain));
      case "agent-seeds": return json(await actionAgentSeeds(body.site, await getSearchCfg(sb)));
      case "agent-search": return json(await actionAgentSearch(body.query, await getSearchCfg(sb)));
      case "agent-discover": return json(await actionAgentDiscover(body.url, body.site));
      case "agent-qualify": return json(await actionAgentQualify(body.url, body.site));
      default: return json({ error: "Action inconnue" }, 400);
    }
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 400);
  }
});
