import HeroTrailer from "@/components/HeroTrailer";
import AwardsDialog from "@/components/AwardsDialog";
import { pageMetadata, privateMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import FilmCard from "@/components/FilmCard";
import CommunityTile from "@/components/CommunityTile";
import Icon, { type IconName } from "@/components/Icon";
import FilmActionBar from "@/components/FilmActionBar";
import FilmStills from "@/components/FilmStills";
import FilmEditorial from "@/components/FilmEditorial";
import PeopleGrid from "@/components/PeopleGrid";
import Poster from "@/components/Poster";
import Breadcrumbs from "@/components/Breadcrumbs";
import FilmMenu from "@/components/FilmMenu";
import TrailerButton from "@/components/TrailerButton";
import WatchSection from "@/components/WatchSection";
import WatchlistButton from "@/components/WatchlistButton";
import FilmComments from "@/components/FilmComments";
import { getWatchlistTiles } from "@/lib/community";
import { filmPageCatalog, toCard } from "@/lib/data";
import { personInfo, roleLabel } from "@/lib/roles";
import { countryName, listJoin, moneyLabel, runtimeLabel, tintStyle, trailerEmbed } from "@/lib/format";
import { streamingService } from "@/lib/watch";
import { SITE_URL } from "@/lib/supabase/config";
import type { Award, Credit, Role } from "@/lib/types";
import Row from "@/components/Row";
import { filmPath } from "@/lib/film-links";


export type Params = { params: Promise<{ slug: string }> };


export async function filmMetadata({ params }: Params): Promise<Metadata> {
  const { film } = await filmPageCatalog((await params).slug);
  if (!film) return privateMetadata("Film not found");
  const by = listJoin(film.directors.map((d) => d.name));
  return pageMetadata(`${film.title} (${film.year})`,film.synopsis||`${film.title}, directed by ${by}.`,filmPath(film.slug, film.directors),`/films/${film.slug}/opengraph-image`);
}

// Crew in the order people look for them.
const CREW_ORDER: Role[] = ["director", "writer", "cinematographer", "editor", "composer", "producer"];
// How many cast members show before "Show all".
const CAST_SHOWN = 6;

export async function FilmPageView({ params }: Params) {
  const { film, films: all, directors: allDirectors } = await filmPageCatalog((await params).slug);
  if (!film) notFound();

  const tiles = await getWatchlistTiles();
  const community = tiles.filter((t) => t.filmSlugs.includes(film.slug));
  const anyDirector = new Set(allDirectors.map((d) => d.id));
  // Films that share a watchlist with this one.
  const companions = new Set(community.flatMap((c) => c.filmSlugs));
  const directorIds = new Set(film.directors.map((d) => d.id));
  const moreByDirector = all.filter((f) => f.id !== film.id && f.directors.some((d) => directorIds.has(d.id)));
  // More like this: TMDB's own recommendations for this film come first (when they're on Pheelm),
  // then films sharing genres and themes, being in a watchlist together, the same country and the
  // same decade; closer years break ties.
  const decade = Math.floor(film.year / 10);
  const recs = new Set(film.tmdb_recs ?? []);
  const themes = new Set(film.keywords ?? []);
  const related = all
    .filter((f) => f.id !== film.id && !moreByDirector.includes(f))
    .map((f) => {
      const recommended = (f.tmdb_id != null && recs.has(f.tmdb_id)) || (film.tmdb_id != null && (f.tmdb_recs ?? []).includes(film.tmdb_id));
      const genres = f.genres.filter((g) => film.genres.includes(g)).length;
      return {
        f,
        recommended,
        genres,
        score:
          (recommended ? 6 : 0) +
          genres * 2 +
          Math.min(3, (f.keywords ?? []).filter((k) => themes.has(k)).length) +
          (companions.has(f.slug) ? 2 : 0) +
          f.countries.filter((c) => film.countries.includes(c)).length +
          (Math.floor(f.year / 10) === decade ? 1 : 0),
      };
    })
    .filter((r) => r.recommended || r.genres > 0)
    .sort((a, b) => b.score - a.score || Math.abs(a.f.year - film.year) - Math.abs(b.f.year - film.year))
    .slice(0, 16)
    .map((r) => r.f);

  const cast = film.credits.filter((c) => c.role === "cast");
  const crew = CREW_ORDER
    .map((role) => ({ role, people: film.credits.filter((c) => c.role === role) }))
    .filter((g) => g.people.length);
  const wins = film.awards.filter((a) => a.result === "won").sort((a, b) => prestige(a.award) - prestige(b.award) || a.year - b.year);
  const noms = film.awards.filter((a) => a.result === "nominated").sort((a, b) => prestige(a.award) - prestige(b.award) || a.year - b.year);
  const embed = trailerEmbed(film.trailer_url);
  const directorNames = film.directors.map((d) => d.name);
  // The hero is a still with the title logo on it when the film has a logo; otherwise its poster.
  const still = film.logo_url ? film.stills?.[0] ?? film.backdrop_url ?? null : null;
  const service = streamingService(film.watch);

  const runtime = runtimeLabel(film.runtime);

  // Cast and crew, one group per job: Director(s), Writer(s), and so on, then the cast by billing.
  // Someone with two jobs appears under each. The first few of the cast show; the rest sit behind "Show all".
  const counts = new Map<Role, number>();
  for (const c of film.credits) counts.set(c.role, (counts.get(c.role) ?? 0) + 1);
  const GROUP_TITLES: Record<string, [string, string]> = {
    director: ["Director", "Directors"], writer: ["Writer", "Writers"], cinematographer: ["Cinematographer", "Cinematographers"],
    editor: ["Editor", "Editors"], composer: ["Composer", "Composers"], producer: ["Producer", "Producers"],
  };
  const entry = (c: Credit) => ({
    info: personInfo(c.person, all, anyDirector),
    role: c.role === "cast" ? (c.character?.trim() || "Actor") : roleLabel(c, counts.get(c.role) ?? 1),
  });
  // Under a heading, a name only repeats its job when it's something more specific (Co-director, Screenplay).
  const groups = crew.map((g) => {
    const [one] = GROUP_TITLES[g.role];
    return { key: g.role as string, title: GROUP_TITLES[g.role][g.people.length > 1 ? 1 : 0], items: g.people.map((c) => { const e = entry(c); return e.role === one ? { ...e, role: "" } : e; }) };
  });
  const castItems = cast.map(entry);
  const peopleCount = groups.reduce((n, g) => n + g.items.length, 0) + castItems.length;
  const details: [string, React.ReactNode][] = [
    ...(film.original_title && film.original_title !== film.title ? ([["Original title", film.original_title]] as [string, React.ReactNode][]) : []),
    [film.countries.length > 1 ? "Countries" : "Country", film.countries.length ? film.countries.map((c, i) => (
      <span key={c}>{i > 0 && ", "}<Link href={`/films?country=${c}`}>{countryName(c)}</Link></span>
    )) : null],
    [film.languages.length > 1 ? "Languages" : "Language", film.languages.length ? film.languages.join(", ") : null],
    ["Genre", film.genres.length ? film.genres.map((g, i) => (
      <span key={g}>{i > 0 && ", "}<Link href={`/films?genre=${encodeURIComponent(g)}`}>{g}</Link></span>
    )) : null],
    ["Running time", runtime],
    ["Released", <Link key="y" href={`/films?decade=${Math.floor(film.year / 10) * 10}s`}>{film.year}</Link>],
    ["Rated", film.certification ? (!film.certification_country || film.certification_country === "US"
      ? <Link key="r" href={`/films?rating=${encodeURIComponent(film.certification)}`}>Rated {film.certification}</Link>
      : `Rated ${film.certification} (${countryName(film.certification_country)})`) : null],
    ...(film.series ? ([["Series", <Link key="s" href={`/films?series=${encodeURIComponent(film.series.name)}`}>{film.series.name}</Link>]] as [string, React.ReactNode][]) : []),
    [(film.companies?.length ?? 0) > 1 ? "Studios" : "Studio", film.companies?.length ? film.companies.slice(0, 4).map((c, i) => (
      <span key={c}>{i > 0 && ", "}<Link href={`/films?studio=${encodeURIComponent(c)}`}>{c}</Link></span>
    )) : null],
    ["Budget", film.budget ? `${moneyLabel(film.budget)} budget` : null],
    ["Box office", film.revenue ? `${moneyLabel(film.revenue)} box office` : null],
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: film.title,
    url: `${SITE_URL}${filmPath(film.slug, film.directors)}`,
    "@id": `${SITE_URL}${filmPath(film.slug, film.directors)}#film`,
    mainEntityOfPage: `${SITE_URL}${filmPath(film.slug, film.directors)}`,
    dateCreated: String(film.year),
    ...(film.runtime ? {duration:`PT${film.runtime}M`}:{}),
    director: film.directors.map((d) => ({ "@type": "Person", name: d.name, url:`${SITE_URL}/${anyDirector.has(d.id)?"directors":"people"}/${d.slug}` })),
    actor: cast.slice(0, 10).map((c) => ({ "@type": "Person", name: c.person.name })),
    image: film.poster_url ?? undefined,
    description: film.synopsis ?? undefined,
    countryOfOrigin: film.countries.map((c) => ({ "@type": "Country", name: countryName(c) })),
    inLanguage: film.languages,
  };

  return (
    <>
      <article className="film-page">
        {/* Hands the film's colour to the whole page, header and footer included, while it's open. */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />

        <Breadcrumbs parent="Films" href="/films" current={film.title} currentHref={filmPath(film.slug, film.directors)} />

        <div className="film-art">
          <div className={`fhero${still ? " has-logo" : ""}`} style={tintStyle(film.color)}>
            <div className="fhero-media">
              {still ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="fhero-still" src={still} alt="" fetchPriority="high" decoding="async" />
              ) : (
                <Poster title={film.title} year={film.year} directors={directorNames} src={film.poster_url} sizes="(min-width: 800px) 46vw, 100vw" priority hero />
              )}
              {still && embed && <HeroTrailer embed={embed} title={film.title} />}
            </div>
            <div className="xhero-info">
              {still && film.logo_url && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="xhero-logo" src={film.logo_url} alt={film.title} />
                  <p className="xhero-meta">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {service && <img className="xhero-service" src={service.logo} alt={service.name} title={service.name} />}
                    <span>{[film.year, film.genres[0]].filter(Boolean).join(" · ")}</span>
                  </p>
                </>
              )}
              <div className="film-actions xhero-actions">
                {embed ? (
                  <TrailerButton embed={embed} title={film.title} className="round-button xhero-play" label="Play trailer" action="trailer" iconOnly />
                ) : (
                  // No trailer on file yet: search YouTube for it instead, with the same button.
                  <a
                    className="round-button xhero-play"
                    data-action="trailer"
                    aria-label="Find trailer on YouTube"
                    title="Find trailer on YouTube"
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent([film.title, film.year, ...directorNames, "trailer"].join(" "))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Icon name="play" className="solid" />
                  </a>
                )}
                <WatchlistButton filmId={film.id} filmTitle={film.title} />
                <FilmMenu filmId={film.id} slug={film.slug} title={film.title} />
              </div>
            </div>
          </div>
        </div>

        <div className="film-body">
          {/* The title shows in the breadcrumb above the hero; the heading stays for screen readers and search. */}
          <h1 className="visually-hidden" id="film-title">{film.title}</h1>

          {/* The story, headed like the sections below it. */}
          {(film.note || film.synopsis) && (
            <section className="film-section film-synopsis" aria-labelledby="synopsis-h">
              <h2 id="synopsis-h">Synopsis</h2>
              {film.note && <p className="film-note">{film.note}</p>}
              {film.synopsis && (
                <div className="film-essay">
                  {film.synopsis.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
                </div>
              )}
            </section>
          )}

          <FilmEditorial filmId={film.id} />

          {/* 2. About: small facts to scan. */}
          <section className="film-section" aria-labelledby="details-h">
            <h2 id="details-h">Details</h2>
            <dl className="details film-about">
              {details.filter(([, v]) => v).map(([k, v]) => (
                <div key={k}>
                  <dt title={k}><Icon name={DETAIL_ICONS[k] ?? "film"} /><span className="visually-hidden">{k}</span></dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {(film.stills?.length ?? 0) > 1 && (
            <section className="film-section" aria-labelledby="stills-h">
              <h2 id="stills-h">Stills</h2>
              <FilmStills stills={film.stills!} title={film.title} />
            </section>
          )}
          {/* 3. Awards: the first two (wins first), then every win and nomination in a sheet. */}
          {(wins.length > 0 || noms.length > 0) && (
            <section className="film-section" aria-labelledby="awards-h">
              <h2 id="awards-h">Awards</h2>
              <AwardList awards={[...wins, ...noms].slice(0, 2)} />
              {wins.length + noms.length > 2 && (
                <AwardsDialog total={wins.length + noms.length} title={`Awards for ${film.title}`}>
                  {wins.length > 0 && <><h3 className="awards-group">{wins.length} {wins.length === 1 ? "win" : "wins"}</h3><AwardList awards={wins} /></>}
                  {noms.length > 0 && <><h3 className="awards-group">{noms.length} {noms.length === 1 ? "nomination" : "nominations"}</h3><AwardList awards={noms} /></>}
                </AwardsDialog>
              )}
            </section>
          )}

          {/* 4. Cast and crew: who made it, each with what they did. */}
          {peopleCount > 0 && (
            <section className="film-section" aria-labelledby="people-h">
              <h2 id="people-h">Cast and crew</h2>
              {groups.map((g) => (
                <div key={g.key} className="people-group">
                  <h3>{g.title}</h3>
                  <PeopleGrid people={g.items} />
                </div>
              ))}
              {castItems.length > 0 && (
                <div className="people-group">
                  <h3>Cast</h3>
                  <PeopleGrid people={castItems.slice(0, CAST_SHOWN)} />
                  {castItems.length > CAST_SHOWN && (
                    <details className="more">
                      <summary className="button ghost small">
                        <span className="more-closed">Show all {castItems.length}</span>
                        <span className="more-open">Show fewer</span>
                      </summary>
                      <PeopleGrid people={castItems.slice(CAST_SHOWN)} />
                    </details>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 5. Where to watch. */}
          <section className="film-section" aria-labelledby="watch-h">
            <h2 id="watch-h">Where to watch</h2>
            <WatchSection watch={film.watch} title={film.title} slug={film.slug} />
          </section>

          {/* 6. What members thought. */}
          <FilmComments filmId={film.id} filmTitle={film.title} />

        </div>
      </article>

      {/* 7. Keep exploring. */}
      {community.length > 0 && (
        <section className="related" aria-labelledby="in-collections-h">
          <div className="section-head">
            <h2 id="in-collections-h">Featured in</h2>
            {community.length > 6 && (
              <Link className="button ghost small" href={`/watchlists?film=${film.slug}`}>All {community.length}</Link>
            )}
          </div>
          <ul className="collection-list">
            {community.slice(0, 6).map((c) => <CommunityTile key={c.id} c={c} filmCount={c.filmCount} />)}
          </ul>
        </section>
      )}
      {moreByDirector.length > 0 && (
        <Row title={`More from ${listJoin(directorNames)}`}>
          {moreByDirector.map((f) => <FilmCard key={f.id} film={toCard(f)} />)}
        </Row>
      )}
      {related.length > 0 && (
        <Row title="More like this">
          {related.map((f) => <FilmCard key={f.id} film={toCard(f)} />)}
        </Row>
      )}

      <FilmActionBar title={film.title} />
    </>
  );
}

const DETAIL_ICONS: Record<string, IconName> = {
  "Original title": "film", "Also known as": "film", Country: "globe", Countries: "globe", Language: "language", Languages: "language",
  Genre: "sparkle", "Running time": "clock", Released: "calendar",
  Rated: "rating", Series: "stack", Studio: "studio", Studios: "studio", Budget: "money", "Box office": "money",
};

function AwardList({ awards }: { awards: Award[] }) {
  return (
    <ul className="award-list">
      {awards.map((a, i) => (
        <li key={i}>
          <span className={`award-badge ${isRegistry(a) ? "kept" : a.result}`}>
            {a.result === "won" && !isRegistry(a) && <Icon name="laurel" />}
            {isRegistry(a) ? "Preserved" : a.result === "won" ? "Won" : "Nominated"}
          </span>
          <span className="award-text">
            <span className="award-name">{a.award}</span>
            <span className="award-what">{isRegistry(a) ? "Selected for the National Film Registry" : a.category}</span>
          </span>
          <span className="award-year">{a.year}</span>
        </li>
      ))}
    </ul>
  );
}

// The festivals and awards people recognise first lead the summary line.
const ORDER = ["Academy Awards", "Cannes Film Festival", "Berlin International Film Festival", "Venice Film Festival", "BAFTA Awards", "César Awards", "Golden Globe Awards", "FESPACO", "Sundance Film Festival"];
function prestige(award: string) {
  const i = ORDER.indexOf(award);
  return i === -1 ? (award === "National Film Registry" ? 99 : 50) : i;
}
const isRegistry = (a: Award) => a.award === "National Film Registry";
