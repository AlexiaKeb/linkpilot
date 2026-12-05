"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Site } from "@/lib/types";
import type { Profile } from "@/lib/templates";
import { Icon } from "./ui";

type Ctx = {
  email: string;
  sites: Site[];
  site: Site | null;
  setSiteId: (id: string) => void;
  reloadSites: () => Promise<void>;
  profile: Profile;
  setProfile: (p: Profile) => void;
  pendingCount: number;
  refreshPending: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);
export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp hors AppShell");
  return c;
}

const NAV = [
  { href: "/app/", label: "Accueil", icon: "home" },
  { href: "/app/agent/", label: "Trouver des backlinks", icon: "spark" },
  { href: "/app/sites/", label: "Mes sites", icon: "globe" },
  { href: "/app/opportunities/", label: "Sites trouvés", icon: "target" },
  { href: "/app/inbox/", label: "Emails à valider", icon: "mail", badge: true },
  { href: "/app/tools/", label: "Outils manuels", icon: "tool" },
  { href: "/app/links/", label: "Mes liens", icon: "link" },
  { href: "/app/settings/", label: "Réglages", icon: "sliders" },
];

function Logo() {
  return (
    <Link href="/app/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 shadow-lg shadow-indigo-500/30">
        <Icon name="spark" className="h-4 w-4" />
      </span>
      LinkPilot
    </Link>
  );
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* stockage indisponible : on ignore */
  }
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [sites, setSites] = useState<Site[]>([]);
  const [siteId, setSiteIdState] = useState<string | null>(null);
  const [profile, setProfileState] = useState<Profile>({ name: "" });
  const [pendingCount, setPendingCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const reloadSites = useCallback(async () => {
    const { data } = await supabase.from("sites").select("*").order("created_at", { ascending: true });
    setSites((data as Site[]) ?? []);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      if (!data.session) {
        router.replace("/login/");
        return;
      }
      setEmail(data.session.user.email ?? "");
      setProfileState(readLocal<Profile>("lp_profile", { name: "" }));
      setSiteIdState(readLocal<string | null>("lp_site", null));
      await reloadSites();
      if (alive) setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (!session) router.replace("/login/");
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const site = useMemo(() => sites.find((s) => s.id === siteId) ?? sites[0] ?? null, [sites, siteId]);

  const refreshPending = useCallback(async () => {
    if (!site) {
      setPendingCount(0);
      return;
    }
    const { data } = await supabase
      .from("emails")
      .select("id, scheduled_at, opportunities!inner(site_id)")
      .eq("status", "draft")
      .eq("opportunities.site_id", site.id);
    const now = Date.now();
    setPendingCount((data ?? []).filter((e: { scheduled_at: string | null }) => !e.scheduled_at || new Date(e.scheduled_at).getTime() <= now).length);
  }, [site]);

  useEffect(() => {
    if (ready) refreshPending();
  }, [ready, refreshPending, pathname]);

  const value: Ctx = {
    email,
    sites,
    site,
    setSiteId: (id) => {
      setSiteIdState(id);
      writeLocal("lp_site", id);
    },
    reloadSites,
    profile,
    setProfile: (p) => {
      setProfileState(p);
      writeLocal("lp_profile", p);
    },
    pendingCount,
    refreshPending,
  };

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/");
  }

  if (!ready) {
    return <div className="flex flex-1 items-center justify-center bg-zinc-50 text-sm text-zinc-500 dark:bg-zinc-950">Chargement…</div>;
  }

  const nav = (
    <nav aria-label="Navigation du tableau de bord" className="space-y-1">
      {NAV.map((n) => {
        const active = n.href === "/app/" ? pathname === "/app/" || pathname === "/app" : pathname.startsWith(n.href.replace(/\/$/, ""));
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setMenuOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              active ? "bg-white/10 text-white shadow-inner" : "text-zinc-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon name={n.icon} className="h-[18px] w-[18px]" />
            <span className="flex-1">{n.label}</span>
            {n.badge && pendingCount > 0 && (
              <span className="rounded-full bg-fuchsia-500 px-2 py-0.5 text-xs font-bold text-white">{pendingCount}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const siteSelect = sites.length > 0 && (
    <div>
      <label htmlFor="site-select" className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-zinc-500">
        Site actif
      </label>
      <select
        id="site-select"
        value={site?.id ?? ""}
        onChange={(e) => value.setSiteId(e.target.value)}
        className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/40 [&>option]:text-zinc-900"
      >
        {sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.domain}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <AppCtx.Provider value={value}>
      <div className="flex min-h-screen flex-1 flex-col bg-zinc-50 text-zinc-900 md:flex-row dark:bg-zinc-950 dark:text-zinc-50">
        {/* Barre mobile */}
        <div className="flex items-center justify-between bg-zinc-950 px-4 py-3 text-white md:hidden">
          <Logo />
          <button onClick={() => setMenuOpen((o) => !o)} aria-label="Menu" aria-expanded={menuOpen} className="rounded-lg p-2 hover:bg-white/10">
            <Icon name={menuOpen ? "x" : "menu"} />
          </button>
        </div>
        {menuOpen && (
          <div className="space-y-4 bg-zinc-950 p-4 md:hidden">
            {siteSelect}
            {nav}
          </div>
        )}

        {/* Barre latérale */}
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 bg-zinc-950 p-4 text-white md:flex">
          <div className="px-2 pt-2">
            <Logo />
          </div>
          {siteSelect}
          {nav}
          <div className="mt-auto space-y-2 border-t border-white/10 pt-4">
            <p className="truncate px-3 text-xs text-zinc-500" title={email}>
              {email}
            </p>
            <button
              onClick={signOut}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-zinc-400 hover:bg-white/5 hover:text-white"
            >
              <Icon name="logout" className="h-[18px] w-[18px]" /> Déconnexion
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1 bg-gradient-to-b from-indigo-50/60 to-zinc-50 p-4 sm:p-6 lg:p-10 dark:from-zinc-950 dark:to-zinc-950">
          <div className="mx-auto max-w-5xl">{children}</div>
        </main>
      </div>
    </AppCtx.Provider>
  );
}
