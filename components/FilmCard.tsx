import type { ReactNode } from "react";
import Link from "next/link";
import { countryName, runtimeLabel, tintStyle } from "@/lib/format";
import type { FilmCard as Card } from "@/lib/types";
import { filmPath } from "@/lib/film-links";
import Poster from "./Poster";
import Paged from "./Paged";
import FilmLink from "./Transitions";
import QuickSave from "./QuickSave";

/**
 * A film in a grid. The same markup serves all three views: large and small posters, and the
 * list view, where the extra columns (country, running time) show as a row for scanning.
 */
/** posterOnly: just the poster, with the title and director as the link's label. */
export default function FilmCard({ film, priority, sizes, note, extra, posterOnly, href, controls, plain, logo }: { film: Card; priority?: boolean; sizes?: string; note?: string; extra?: string; posterOnly?: boolean; href?: string; controls?: ReactNode; plain?: boolean; logo?: string | null }) {
  const CardLink = href ? Link : FilmLink;
  const label = posterOnly ? `${film.title}, ${film.year}, ${film.directors.join(" and ")}` : undefined;
  // Plain: the same card without a link (the home page, before sign-up).
  const Wrap = (plain ? "span" : CardLink) as React.ElementType;
  const wrapProps = plain ? { className: "card-plain", role: "img", "aria-label": label ?? `${film.title}, ${film.year}` } : { href: href ?? filmPath(film.slug, film.directors), "aria-label": label };
  return (
    <li className={`film-card${posterOnly ? " is-poster-only" : ""}`} style={tintStyle(film.color)}>
      <Wrap {...wrapProps}>
        <Poster title={film.title} year={film.year} directors={film.directors} src={film.poster_url} priority={priority} sizes={sizes} />
        <span className="film-card-title" title={film.title}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo ? <img className="film-card-logo" src={logo} alt={film.title} loading="lazy" /> : film.title}
        </span>
        <span className="film-card-meta">
          {/* The year, then: on a person's page, what they did; elsewhere, who directed it. One line, cut with an ellipsis. */}
          <span className="film-card-year">{film.year} • </span>{note ?? film.directors.join(" and ")}
        </span>
        {extra && <span className="film-card-extra">{extra}</span>}
        <span className="film-card-col film-card-year-col">{film.year}</span>
        <span className="film-card-col film-card-country">{film.countries.map(countryName).join(", ")}</span>
        <span className="film-card-col film-card-runtime">{runtimeLabel(film.runtime) ?? "–"}</span>
      </Wrap>
      {!posterOnly && !href && <QuickSave filmId={film.id} title={film.title} />}
      {controls}
    </li>
  );
}

export function FilmGrid({ films, priority = 0, notes, extras, paged = false }: { films: Card[]; priority?: number; notes?: Record<string, string>; extras?: Record<string, string>; paged?: boolean }) {
  const cards = films.map((f, i) => (
    <FilmCard key={f.id} film={f} priority={i < priority} note={notes?.[f.id]} extra={extras?.[f.id]} />
  ));
  return paged ? <Paged className="film-grid">{cards}</Paged> : <ul className="film-grid">{cards}</ul>;
}
