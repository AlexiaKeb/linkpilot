import type { Opportunity, Site } from "./types";
import { domainOf } from "./types";

export type Profile = { name: string };

function pitch(site: Site): string {
  const d = (site.description ?? "").trim();
  if (d) {
    const first = d.split(/(?<=[.!?])\s/)[0];
    return first.length > 160 ? first.slice(0, 157) + "…" : first;
  }
  return site.niche ? `du contenu autour de ${site.niche}` : "du contenu complémentaire pour vos lecteurs";
}

const OPT_OUT = "\n\nSi vous ne souhaitez pas recevoir de message de ma part, répondez simplement « stop ».";

/** Génère un email d'approche personnalisé (étape 0) ou une relance (étapes 1 et 2). */
export function generateEmail(
  opp: Pick<Opportunity, "type" | "title" | "target_url" | "target_domain" | "reason" | "contact_name">,
  site: Site,
  profile: Profile,
  step: 0 | 1 | 2 = 0,
  prevSubject = "",
): { subject: string; body: string } {
  const brand = site.name || site.domain;
  const url = `https://${site.domain}`;
  const title = opp.title || opp.target_domain || domainOf(opp.target_url);
  const sign = profile.name.trim() || "[Ton prénom]";
  const hello = opp.contact_name ? `Bonjour ${opp.contact_name.split(" ")[0]},` : "Bonjour,";
  const niche = site.niche || "ce sujet";

  if (step === 1) {
    return {
      subject: prevSubject.startsWith("Re:") ? prevSubject : `Re: ${prevSubject}`,
      body: `${hello}\n\nJe me permets de revenir vers vous au sujet de mon message précédent, au cas où il se serait perdu dans votre boîte de réception. Qu'en pensez-vous ?\n\nMerci d'avance,\n${sign}`,
    };
  }
  if (step === 2) {
    return {
      subject: prevSubject.startsWith("Re:") ? prevSubject : `Re: ${prevSubject}`,
      body: `${hello}\n\nDernier message de ma part pour ne pas encombrer votre boîte : si le sujet ne vous concerne pas, aucun souci, je ne vous relancerai plus.\n\nBelle continuation,\n${sign}`,
    };
  }

  switch (opp.type) {
    case "unlinked_mention":
      return {
        subject: `Votre page mentionne ${brand}`,
        body: `${hello}\n\nJ'ai découvert votre page « ${title} » (${opp.target_url}) et j'ai vu que vous mentionnez ${brand}. Merci beaucoup !\n\nSerait-il possible d'ajouter un lien vers ${url} sur cette mention ? Cela permettrait à vos lecteurs de retrouver facilement le site.\n\nMerci d'avance,\n${sign}${OPT_OUT}`,
      };
    case "broken_link":
      return {
        subject: `Un lien ne fonctionne plus sur « ${title} »`,
        body: `${hello}\n\nEn parcourant votre page « ${title} » (${opp.target_url}), j'ai remarqué qu'un lien ne fonctionne plus${opp.reason ? ` : ${opp.reason}` : ""}.\n\nSi cela peut vous aider à le remplacer, ${brand} (${url}) propose ${pitch(site)} et pourrait être une alternative pertinente pour vos lecteurs. Dans tous les cas, j'espère que ce signalement vous sera utile.\n\nBonne journée,\n${sign}${OPT_OUT}`,
      };
    case "resource_page":
      return {
        subject: `Suggestion pour votre page « ${title} »`,
        body: `${hello}\n\nVotre page « ${title} » (${opp.target_url}) recense des ressources sur ${niche}, et je pense que ${brand} (${url}) pourrait y trouver sa place : ${pitch(site)}.\n\nSi vous estimez que cela apporte quelque chose à vos lecteurs, je vous laisse juger. Merci pour le temps accordé,\n${sign}${OPT_OUT}`,
      };
    case "competitor_gap":
      return {
        subject: `Une ressource de plus pour « ${title} »`,
        body: `${hello}\n\nVotre page « ${title} » (${opp.target_url}) cite déjà plusieurs acteurs de ce domaine. ${brand} (${url}) propose ${pitch(site)} et pourrait compléter votre sélection.\n\nJe reste à disposition si vous souhaitez plus d'informations.\n\nCordialement,\n${sign}${OPT_OUT}`,
      };
    case "guest_post":
      return {
        subject: `Proposition d'article pour ${opp.target_domain}`,
        body: `${hello}\n\nJe souhaite vous proposer un article invité, inédit, sur ${niche}, adapté à l'audience de ${opp.target_domain}.\n\nVoici l'angle que j'imagine : [décris ton idée d'article en une phrase]\n\nJe suis lié(e) à ${brand} (${url}). Si l'idée vous intéresse, je vous envoie un plan détaillé.\n\nCordialement,\n${sign}${OPT_OUT}`,
      };
    case "pr":
      return {
        subject: `Pour votre rubrique : ${brand}`,
        body: `${hello}\n\nVotre travail autour de « ${title} » touche un sujet proche de ${brand} (${url}) : ${pitch(site)}.\n\n[Précise ici l'angle ou l'actualité que tu proposes]\n\nSi un angle vous intéresse, je peux vous envoyer plus d'éléments : chiffres, visuels, témoignage.\n\nCordialement,\n${sign}${OPT_OUT}`,
      };
  }
}

/** Un email ne peut être validé tant qu'il reste un champ [à compléter]. */
export function hasPlaceholder(text: string): boolean {
  return /\[[^\]]{3,}\]/.test(text);
}
