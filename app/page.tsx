import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import EarlyAccessButton, { EarlyAccessGate } from "@/components/EarlyAccessButton";
import CurvedCarousel from "@/components/CurvedCarousel";
import FeatureGrid, { type HomeFeature } from "@/components/home/FeatureGrid";
import { getFilms, toCard } from "@/lib/data";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site";
import { SITE_URL } from "@/lib/supabase/config";
import { EARLY_ACCESS } from "@/lib/launch";

export const revalidate = 3600; // admin saves refresh it right away
export const metadata: Metadata = publicPageMetadata("/");

const ALL_FAQS: [string, string, ("early" | "launched")?][] = [
  ["What is Pheelm?", "Pheelm is a platform to discover films by Black directors from around the world, explore the people behind them, and connect with other film enthusiasts."],
  ["Why was Pheelm created?", "Black directors have made significant contributions to cinema, yet many of their films remain overlooked or difficult to discover. Pheelm aims to make their work more visible and accessible to audiences everywhere."],
  ["What can I do on Pheelm?", "You can discover films, explore directors, save your favorites, create watchlists, and connect with a community of film enthusiasts."],
  ["Is Pheelm a streaming service?", "No. Pheelm is a film discovery platform. We help you find and learn about films, but we don’t host or stream them."],
  ["Is Pheelm free?", "Yes. Pheelm will be free to explore and use."],
  ["What is early access?", "Early access gives you the opportunity to explore Pheelm before its public launch, try its features, and share feedback to help us improve the platform.", "early"],
  ["When will Pheelm fully launch?", "We’re still working on Pheelm and don’t have an official public launch date yet.", "early"],
  ["Who can join?", "Anyone interested in cinema is welcome. Whether you’re a casual viewer, a film enthusiast, or a filmmaker, Pheelm is for you."],
  ["How can I support Pheelm?", "You can support us by joining the early access list, sharing Pheelm with others, and providing feedback as we build the platform.", "early"],
  ["How can I support Pheelm?", "You can support us by creating an account, sharing Pheelm with others, sending feedback, or making a donation.", "launched"],
];
// Early-access questions show only during early access; "launched" ones only after.
const FAQS: [string, string][] = ALL_FAQS
  .filter(([, , when]) => !when || (when === "early") === EARLY_ACCESS)
  .map(([q, a]) => [q, a]);


const ICONIC = [
  "sinners", "moonlight", "get-out", "black-panther", "12-years-a-slave", "do-the-right-thing", "boyz-n-the-hood",
  "daughters-of-the-dust", "selma", "malcolm-x", "us", "nope", "love-and-basketball", "fruitvale-station",
];

// The four parts of Pheelm, each with a screenshot of its real page (public/home).
const FEATURES: HomeFeature[] = [
  { id: "films", shot: "films", title: "Films", intro: "Discover films by Black directors from around the world, explore different genres and generations, learn about each film, and find where to watch.",
    alt: "The Films page: a search bar, filters and film posters." },
  { id: "directors", shot: "directors", title: "Directors", intro: "Discover the people behind your favorite films, learn about their backgrounds, careers, and explore their filmographies.",
    alt: "The Directors page: cards for directors such as Spike Lee, Charles Burnett and Ousmane Sembène, each with posters of their films." },
  { id: "watchlists", shot: "watchlists", title: "Watchlists", intro: "Organize films into personalized watchlists, discover and follow collections created by the community, and collaborate with other members.",
    alt: "The Watchlists page: community watchlists such as The Birth of African Cinema and Nollywood, each with three posters." },
  { id: "members", shot: "members", title: "Members", intro: "Create your personal profile, connect with other film enthusiasts, share your thoughts, and engage in conversations about cinema.",
    alt: "Leo's profile on Pheelm: his photo, name and handle, and his watchlists." },
];

/**
 * The home page tells what Pheelm is in three parts (films, directors, community), each a short
 * statement followed by a row that shows it, then a closing call to sign up. While Pheelm is in
 * early access (lib/launch.ts), every film, director and collection on it opens the sign-up sheet.
 */
export default async function Home() {
  const films = await getFilms();

  // The hero row: iconic films, in this order. Any that aren't in the catalog are skipped.
  const bySlug = new Map(films.map((f) => [f.slug, f]));
  const essential = ICONIC.map((slug) => bySlug.get(slug)).filter((f) => !!f);
  const slides = essential.flatMap((f) => {
    const c = toCard(f);
    return c.poster_url ? [{ title: c.title, kicker: `${c.year} • ${c.directors.join(" and ")}`, image: c.poster_url.replace("/w500/", "/w780/"), alt: `Poster for ${c.title}` }] : [];
  });
  // For search engines: the site, with a search box that opens the Films page's search.
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: SITE_NAME,
        url: SITE_URL,
        description: SITE_DESCRIPTION,
        potentialAction: { "@type": "SearchAction", target: `${SITE_URL}/films?q={search_term_string}`, "query-input": "required name=search_term_string" },
      },
      { "@type": "FAQPage", mainEntity: FAQS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      { "@type": "Organization", name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/apple-icon` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <EarlyAccessGate>
      <div className="home-lead">
      <section className="statement is-hero" aria-labelledby="home-title">
        <div className="statement-body">
          <h1 id="home-title">Discover films by Black directors.</h1>
          <p>Pheelm is a platform to discover and learn more about films directed by Black filmmakers around the world.</p>
          <div className="actions">
            <EarlyAccessButton />
          </div>
        </div>
      </section>

      <div className="home-carousel">
        <CurvedCarousel bare bend={0} auto={0.35} ariaLabel="Essential films" ink="var(--ink)" slides={slides} />
      </div>
      </div>

      <div className="home-block">
        <FeatureGrid features={FEATURES} />
      </div>
      </EarlyAccessGate>

      <div className="home-block">
      <section className="faq" aria-labelledby="faq-title">
        <div className="faq-body">
          <h2 id="faq-title">Frequently Asked Questions</h2>
          <div className="faq-list">
            {FAQS.map(([q, a], i) => (
              <details key={q} name="faq" className="faq-card" open={i === 0}>
                <summary>
                  <span>{q}</span>
                  <span className="faq-mark" aria-hidden="true" />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      </div>

      <div className="home-block">
      <section className="statement is-cta" aria-labelledby="join-title">
        <div className="statement-body cta-card">
          <h2 id="join-title">{EARLY_ACCESS ? "Sign up to get early access" : "Create your free account."}</h2>
          <p>{EARLY_ACCESS ? "Sign up to discover films, create watchlists, follow directors, and connect with other film enthusiasts." : "Save films, create watchlists, follow directors, and make Pheelm your own."}</p>
          <div className="actions">
            <EarlyAccessButton />
          </div>
        </div>
      </section>
      </div>

    </>
  );
}
