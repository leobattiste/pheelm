import type { Metadata } from "next";
import CommunityTile from "@/components/CommunityTile";
import DirectorCard from "@/components/DirectorCard";
import ExploreChips from "@/components/ExploreChips";
import ExploreHero from "@/components/ExploreHero";
import FilmCard from "@/components/FilmCard";
import Row from "@/components/Row";
import { toCard } from "@/lib/data";
import { getExplore, type ExploreRow } from "@/lib/explore";
import { countryName } from "@/lib/format";
import { publicPageMetadata } from "@/lib/seo";
import type { Film } from "@/lib/types";

export const revalidate = 3600; // the weekly picks change on Monday; admin saves refresh it right away
export const metadata: Metadata = publicPageMetadata("/explore");

const SIZES = "(min-width: 900px) 188px, (min-width: 640px) 27vw, 40vw";

function Films({ title, href, films, notes }: { title: string; href?: string; films: Film[]; notes?: Record<string, string> }) {
  if (!films.length) return null;
  return (
    <Row title={title} href={href} chevron className="explore-row">
      {films.map((f) => <FilmCard key={f.id} film={toCard(f)} sizes={SIZES} note={notes?.[f.id]} />)}
    </Row>
  );
}

const Rows = ({ rows }: { rows: ExploreRow[] }) => <>{rows.map((r) => <Films key={r.href} {...r} />)}</>;

export default async function ExplorePage() {
  const x = await getExplore();
  const tabs = ["All", "Decades", "Genres", "Countries", "Streaming"];
  const around = Object.fromEntries(x.aroundTheWorld.map(({ country, film }) => [film.id, countryName(country)]));

  return (
    <div className="explore">
      <h1 className="visually-hidden">Explore</h1>
      <ExploreHero films={x.hero} />

      <ExploreChips tabs={tabs}>
        <>
          <Films title="New on Pheelm" href="/films?sort=added" films={x.recent} />
          <Films title="Award winners" href="/films?award=won" films={x.awarded} />
          {x.spotlights.length > 0 && (
            <section className="explore-section page" aria-labelledby="spotlight-h">
              <h2 id="spotlight-h" className="explore-h">Director spotlight</h2>
              <ul className="collection-list explore-lists">
                {x.spotlights.map((d) => <DirectorCard key={d.id} director={d} />)}
              </ul>
            </section>
          )}
          <Films title="Around the world" films={x.aroundTheWorld.map((a) => a.film)} notes={around} />
          {x.watchlists.length > 0 && (
            <section className="explore-section page" aria-labelledby="lists-h">
              <h2 id="lists-h" className="explore-h">Community watchlists</h2>
              <ul className="collection-list explore-lists">
                {x.watchlists.map((c) => <CommunityTile key={c.id} c={c} />)}
              </ul>
            </section>
          )}
        </>
        <Rows rows={x.groups.decades} />
        <Rows rows={x.groups.genres} />
        <Rows rows={x.groups.countries} />
        <Rows rows={x.groups.services} />
      </ExploreChips>
    </div>
  );
}
