import Link from "next/link";

const steps = [
  {
    n: "1",
    title: "Tu connectes ton site",
    text: "Tu donnes ton domaine. L'IA comprend ta niche, tes pages fortes et tes concurrents en 2 minutes.",
  },
  {
    n: "2",
    title: "LinkPilot trouve les opportunités",
    text: "Mentions sans lien, liens cassés, pages ressources, sites qui lient tes concurrents : classés par chances de réussite.",
  },
  {
    n: "3",
    title: "Tu valides, il envoie",
    text: "Chaque semaine, 10 à 20 emails personnalisés t'attendent. Tu approuves en 5 minutes, ils partent depuis ta boîte mail.",
  },
  {
    n: "4",
    title: "Tu vois les liens arriver",
    text: "Relances automatiques, tri des réponses, et vérification que le lien est bien en ligne.",
  },
];

const plans = [
  { name: "Starter", price: "49 €", items: ["1 site", "100 emails / mois", "Relances automatiques"] },
  {
    name: "Pro",
    price: "99 €",
    items: ["3 sites", "400 emails / mois", "Suivi des liens perdus", "Tri des réponses"],
    featured: true,
  },
  { name: "Agence", price: "249 €", items: ["10 sites", "Marque blanche", "Équipe multi-utilisateurs"] },
];

export default function Home() {
  return (
    <div className="flex flex-col flex-1 bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <span className="text-lg font-bold tracking-tight">LinkPilot</span>
        <Link
          href="/login/"
          className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Se connecter
        </Link>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-6">
        <section className="py-16 text-center sm:py-24">
          <p className="mb-4 text-sm font-medium text-indigo-600 dark:text-indigo-400">
            L&apos;autopilote de netlinking
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            Des backlinks, sans y passer tes journées.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
            Connecte ton site, valide 10 emails par semaine, reçois des liens. LinkPilot trouve les
            opportunités, rédige des messages vraiment personnalisés, relance et vérifie. Toi, tu
            gardes la main.
          </p>
          <div className="mt-10 flex justify-center">
            <Link
              href="/login/"
              className="rounded-full bg-indigo-600 px-8 py-3 text-base font-semibold text-white hover:bg-indigo-500"
            >
              Commencer gratuitement
            </Link>
          </div>
        </section>

        <section className="py-12">
          <h2 className="mb-10 text-center text-3xl font-bold tracking-tight">Comment ça marche</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {steps.map((s) => (
              <div
                key={s.n}
                className="rounded-2xl border border-zinc-200 p-6 dark:border-zinc-800"
              >
                <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                  {s.n}
                </div>
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-2 text-zinc-600 dark:text-zinc-400">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="py-12">
          <h2 className="mb-10 text-center text-3xl font-bold tracking-tight">Un abonnement simple</h2>
          <div className="grid gap-6 sm:grid-cols-3">
            {plans.map((p) => (
              <div
                key={p.name}
                className={`rounded-2xl border p-6 ${
                  p.featured
                    ? "border-indigo-600 ring-2 ring-indigo-600"
                    : "border-zinc-200 dark:border-zinc-800"
                }`}
              >
                <h3 className="text-lg font-semibold">{p.name}</h3>
                <p className="mt-2 text-4xl font-bold">
                  {p.price}
                  <span className="text-base font-normal text-zinc-500"> / mois</span>
                </p>
                <ul className="mt-4 space-y-2 text-zinc-600 dark:text-zinc-400">
                  {p.items.map((i) => (
                    <li key={i}>✓ {i}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl px-6 py-8 text-center text-sm text-zinc-500">
        © {new Date().getFullYear()} LinkPilot
      </footer>
    </div>
  );
}
