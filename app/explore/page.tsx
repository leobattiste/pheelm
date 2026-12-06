import type { Metadata } from "next";
import Link from "next/link";
import CommunityTile from "@/components/CommunityTile";
import DirectorCard from "@/components/DirectorCard";
import ExploreHero from "@/components/ExploreHero";
import FilmCard from "@/components/FilmCard";
import Row from "@/components/Row";
import { toCard } from "@/lib/data";
import { getExplore } from "@/lib/explore";
import { tintStyle } from "@/lib/format";
import { publicPageMetadata } from "@/lib/seo";

// Each streaming card takes its service's colour, matching the logo's own background.
const BRAND: Record<string, string> = {
  Netflix: "#000000", Max: "#002be7", Hulu: "#1ce783", "Prime Video": "#00a8e1", "Disney+": "#0e1d54", "Apple TV": "#000000",
  "Paramount+": "#0064ff", Peacock: "#000000", "Criterion Channel": "#000000", MUBI: "#000000", Tubi: "#7408ff",
};

export const revalidate = 3600; // the weekly picks change on Monday; admin saves refresh it right away
export const metadata: Metadata = publicPageMetadata("/explore");

const SIZES = "(min-width: 900px) 188px, (min-width: 640px) 27vw, 40vw";

/* eslint-disable @next/next/no-img-element */
export default async function ExplorePage() {
  const x = await getExplore();

  return (
    <div className="explore">
      <h1 className="visually-hidden">Explore</h1>
      {x.hero.length > 0 && <section className="row explore-week" aria-labelledby="week-h">
        <div className="row-head"><div className="row-title"><h2 id="week-h">Films of the week</h2></div></div>
        <ExploreHero films={x.hero} />
      </section>}

      {x.recent.length > 0 && (
        <Row title="Recently added" href="/films?sort=added" chevron className="explore-row">
          {x.recent.map((f) => <FilmCard key={f.id} film={toCard(f)} sizes={SIZES} posterOnly />)}
        </Row>
      )}

      {x.winners.length > 0 && (
        <Row title="Award winners" href="/films?award=won&sort=awards" chevron className="explore-row">
          {x.winners.map((f) => <FilmCard key={f.id} film={toCard(f)} sizes={SIZES} posterOnly />)}
        </Row>
      )}

      {x.popular.length > 0 && (
        <Row title="Popular" href="/films?sort=awards" chevron className="explore-row">
          {x.popular.map((f) => <FilmCard key={f.id} film={toCard(f)} sizes={SIZES} posterOnly />)}
        </Row>
      )}

      {x.spotlights.length > 0 && (
        <Row title="Director spotlight" href="/directors" chevron className="explore-row">
          {x.spotlights.map((d) => <DirectorCard key={d.id} director={d} />)}
        </Row>
      )}

      {x.watchlists.length > 0 && (
        <Row title="Featured watchlists" href="/watchlists" chevron className="explore-row">
          {x.watchlists.map((c) => <CommunityTile key={c.id} c={c} />)}
        </Row>
      )}

      {x.browse.genres.length > 0 && (
        <Row title="Genres" className="explore-row">
          {x.browse.genres.map((g) => (
            <li key={g.href} className="xtile">
              <Link href={g.href} prefetch={false} aria-label={`${g.label} films`}>
                <span className="xtile-art is-genre" style={tintStyle(g.color)}>
                  <span className="xtile-genre">{g.label}</span>
                  <span className="xtile-fan" aria-hidden="true">
                    {(g.posters ?? []).map((p, i) => p && <img key={i} src={p} alt="" loading="lazy" />)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </Row>
      )}

      {x.browse.services.length > 0 && (
        <Row title="Streaming" className="explore-row">
          {x.browse.services.map((v) => (
            <li key={v.href} className="xtile">
              <Link href={v.href} prefetch={false} aria-label={`Films on ${v.label}`}>
                <span className="xtile-art is-service" style={{ "--brand": BRAND[v.label] ?? "#111" } as React.CSSProperties}>
                  {v.logo ? (
                    <>
                      <img className="xtile-blur" src={v.logo} alt="" aria-hidden="true" loading="lazy" />
                      <img className="xtile-logo" src={v.logo} alt="" loading="lazy" />
                    </>
                  ) : <span className="xtile-initial">{v.label[0]}</span>}
                </span>
              </Link>
            </li>
          ))}
        </Row>
      )}

      {x.browse.decades.length > 0 && (
        <Row title="Decades" className="explore-row">
          {[...x.browse.decades].reverse().map((d) => {
            const y = Number(d.label.slice(0, 4));
            return (
              <li key={d.href} className="xtile">
                <Link href={d.href} prefetch={false} aria-label={`Films from the ${d.label}`}>
                  <span className={`xtile-art browse-card is-decade era-${y}`}>
                    <span className="browse-big is-long">{d.label}</span>
                    <span className="browse-era" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            );
          })}
        </Row>
      )}
    </div>
  );
}
