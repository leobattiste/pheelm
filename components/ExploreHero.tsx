import { filmPath } from "@/lib/film-links";
import { srcSet, tintStyle } from "@/lib/format";
import type { Film } from "@/lib/types";
import { serviceName } from "@/lib/watch";
import FilmMenu from "./FilmMenu";
import FilmLink from "./Transitions";
import WatchlistButton from "./WatchlistButton";

/** Where to stream it: the first streaming or free service with a logo. */
function service(film: Film) {
  const w = (film.watch ?? []).find((o) => (o.kind === "stream" || o.kind === "free") && o.logo);
  return w ? { name: serviceName(w.provider), logo: w.logo! } : null;
}

/**
 * The carousel at the top of Explore: tall poster cards that swipe sideways, the next ones peeking
 * at the edges. Each card fades into its poster's colour at the bottom, where the title logo,
 * where to stream it, the year and genre, and Watchlist and ⋯ sit. The poster opens the film.
 */
/* eslint-disable @next/next/no-img-element */
export default function ExploreHero({ films }: { films: Film[] }) {
  if (!films.length) return null;
  return (
    <section className="xhero" aria-label="This week’s picks">
      <ul className="xhero-track">
        {films.map((f, i) => {
          const s = service(f);
          const href = filmPath(f.slug, f.directors.map((d) => d.name));
          return (
            <li key={f.id} className="xhero-card" style={tintStyle(f.color)}>
              {f.poster_url && (
                <img className="xhero-poster" src={f.poster_url} srcSet={srcSet(f.poster_url)} sizes="(min-width: 700px) 420px, 80vw" alt="" loading={i < 2 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} />
              )}
              <FilmLink href={href} className="xhero-link"><span className="visually-hidden">{f.title}, {f.year}</span></FilmLink>
              <div className="xhero-info">
                {i === 0 && <span className="xhero-kicker">Movie of the week</span>}
                {f.logo_url ? <img className="xhero-logo" src={f.logo_url} alt={f.title} /> : <h2 className="xhero-title">{f.title}</h2>}
                <p className="xhero-meta">
                  {s && <img className="xhero-service" src={s.logo} alt={s.name} title={s.name} />}
                  <span>{[f.year, f.genres[0]].filter(Boolean).join(" · ")}</span>
                </p>
                <div className="xhero-actions">
                  <WatchlistButton filmId={f.id} filmTitle={f.title} />
                  <FilmMenu filmId={f.id} slug={f.slug} title={f.title} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
