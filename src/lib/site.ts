// URL publique canonique du site. À définir via NEXT_PUBLIC_SITE_URL dès que le domaine final est connu.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://linkpilot.pages.dev").replace(/\/$/, "");

export const SITE_NAME = "LinkPilot";
export const SITE_DESCRIPTION =
  "Connecte ton site, valide 10 emails par semaine, reçois des backlinks. L'autopilote de netlinking qui trouve les opportunités, rédige, relance et vérifie à ta place.";
