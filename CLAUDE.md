# LinkPilot — règles de projet

## Règle n°1 : le SEO est intégré dès la conception (demande explicite de la fondatrice)

Toute page ou fonctionnalité publique est construite avec le référencement naturel en tête **dès le premier commit**, jamais "plus tard".

Checklist obligatoire pour chaque nouvelle page publique :
- Un `metadata` propre à la page : `title` unique (< 60 car.), `description` unique (120-160 car.), `alternates.canonical`, Open Graph et Twitter.
- Un seul `<h1>` par page, hiérarchie `h2 > h3` logique, HTML sémantique (`header`, `main`, `section`, `nav`, `footer`).
- Données structurées JSON-LD adaptées (SoftwareApplication, FAQPage, Article, BreadcrumbList...).
- Ajouter l'URL dans `src/app/sitemap.ts`.
- Liens internes avec des ancres descriptives ; images avec `alt` ; pas de texte caché ni de bourrage de mots-clés.
- Performance (Core Web Vitals) : pas de JS inutile, pas de librairie lourde, polices via `next/font`, pages statiques.
- Contenu en français naturel, écrit pour l'intention de recherche, honnête (aucune promesse fausse).
- Pages privées (`/app`, `/login`, tout espace connecté) : `robots: { index: false }`, et exclues du sitemap.

## Contexte technique
- Next.js en export statique (`output: "export"`), hébergé gratuitement sur Cloudflare. Backend : Supabase.
- URL canonique du site : variable `NEXT_PUBLIC_SITE_URL` (voir `src/lib/site.ts`). À définir dès que le domaine final est connu.
- Zéro budget : n'introduire aucun service payant sans accord explicite.
- Lire `node_modules/next/dist/docs/` avant d'utiliser une API Next.js (cette version diffère de la doc habituelle).
