import { serviceName } from "@/lib/watch";
import "server-only";

import { createClient } from "@supabase/supabase-js";
import { getCommunityCollections, MIN_FILMS, type CommunityCollection } from "@/lib/community";
import { getDirectors, getFilms, toDirectorSummary } from "@/lib/data";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabaseEnabled } from "@/lib/supabase/config";
import type { DirectorSummary, Film } from "@/lib/types";

/**
 * What the Explore page shows this week. Every weekly pick comes from the week number, so nobody has
 * to schedule anything, every visitor sees the same picks, and the page changes on Monday (UTC).
 * Each pool is put in a fixed order once (by a hash of its ids, so it isn't alphabetical) and the
 * week walks through it, so nothing comes round again before the whole pool has had its turn.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// 5 January 1970 was a Monday: weeks are counted from there, starting Monday 00:00 UTC.
const FIRST_MONDAY = Date.UTC(1970, 0, 5);

export function weekIndex(now = Date.now()) {
  return Math.floor((now - FIRST_MONDAY) / WEEK_MS);
}

/** The Monday this week started, as YYYY-MM-DD (the key an admin pin is stored under). */
export function weekStart(now = Date.now()) {
  return new Date(FIRST_MONDAY + weekIndex(now) * WEEK_MS).toISOString().slice(0, 10);
}

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The pool in its fixed order. */
function shuffled<T>(items: T[], id: (item: T) => string) {
  return [...items].sort((a, b) => hash(id(a)) - hash(id(b)) || id(a).localeCompare(id(b)));
}

/** `count` items starting at this week's place in the pool, wrapping round. */
/** The same items, reordered (as little as possible) so no two neighbours share a key. */
function spread<T>(items: T[], key: (item: T) => string): T[] {
  const left = [...items];
  const out: T[] = [];
  while (left.length) {
    const prev = out.length ? key(out[out.length - 1]) : null;
    const i = left.findIndex((x) => key(x) !== prev);
    out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}

function rotate<T>(pool: T[], week: number, count: number) {
  if (!pool.length) return [];
  const n = Math.min(count, pool.length);
  const start = (((week * n) % pool.length) + pool.length) % pool.length;
  return Array.from({ length: n }, (_, i) => pool[(start + i) % pool.length]);
}

// "Popular" on Pheelm means the most awarded: wins first, then nominations, then newer films.
const wins = (f: Film) => f.awards.filter((a) => a.result === "won").length;
const noms = (f: Film) => f.awards.length;
const byPopularity = (a: Film, b: Film) => wins(b) - wins(a) || noms(b) - noms(a) || b.year - a.year;
const complete = (f: Film) => !!f.poster_url && !!f.synopsis;

async function pinnedFilmId(week: string) {
  if (!supabaseEnabled) return null;
  const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { data, error } = await db.from("explore_pins").select("film_id").eq("week", week).maybeSingle();
  if (error) return null; // Not set up yet, or a slow moment: the automatic pick stands in.
  return (data?.film_id as string | undefined) ?? null;
}

export type Explore = {
  week: string;
  movieOfTheWeek: Film | null;
  pinned: boolean;
  popular: Film[];
  recent: Film[];
  winners: Film[];
  spotlights: DirectorSummary[];
  aroundTheWorld: { country: string; film: Film }[];
  watchlists: CommunityCollection[];
  browse: Browse;
  /** The carousel at the top: Movie of the week first, then five more picks for the week. */
  hero: Film[];
};

/** What "Keep exploring" links to: each card opens the Films page filtered that way. */
export type BrowseCard = { label: string; href: string; count: number; poster?: string | null; posters?: (string | null)[]; color?: string | null; logo?: string | null };
export type Browse = { decades: BrowseCard[]; genres: BrowseCard[]; services: BrowseCard[] };

// The big streaming services, in the order people look for them; only those with films here show.
const SERVICES = ["Netflix", "Max", "Hulu", "Prime Video", "Disney+", "Apple TV", "Paramount+", "Peacock", "Criterion Channel", "MUBI", "Tubi"];

function browseLinks(films: Film[]): Browse {
  const q = (k: string, v: string) => `/films?${k}=${encodeURIComponent(v)}`;
  const top = (list: Film[]) => [...list].filter((f) => f.poster_url).sort(byPopularity);
  const group = (key: (f: Film) => string[]) => {
    const m = new Map<string, Film[]>();
    for (const f of films) for (const k of key(f)) m.set(k, [...(m.get(k) ?? []), f]);
    return m;
  };

  // Decades, oldest first, each behind the poster of its best-known film.
  const decades = [...group((f) => [`${Math.floor(f.year / 10) * 10}s`])]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([d, list]) => ({ label: d, href: q("decade", d), count: list.length, poster: top(list)[0]?.poster_url ?? null }));

  // Genres, most films first, tinted by their best-known film with two posters fanned on top.
  // No poster shows on two genre cards: each takes the best-known films not used by a card before it.
  const usedPosters = new Set<string>();
  const genres = [...group((f) => f.genres)]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 14)
    .map(([g, list]) => {
      const best = top(list).filter((f) => !usedPosters.has(f.id)).slice(0, 2);
      best.forEach((f) => usedPosters.add(f.id));
      return { label: g, href: q("genre", g), count: list.length, posters: best.map((f) => f.poster_url), color: best.find((f) => f.color)?.color ?? null };
    });

  // The big streaming services only, with TMDB's logo for each.
  const streams = group((f) => [...new Set((f.watch ?? []).filter((w) => w.kind === "stream" || w.kind === "free").map((w) => serviceName(w.provider)))]);
  // Each service's own logo: from its main listing, not a channel inside another app (TMDB's
  // "HBO Max Amazon Channel" logo is HBO Max *on* Prime Video), an ad tier or a store.
  const logos = new Map<string, { logo: string; rank: number }>();
  const rank = (p: string) => (/channel|with ads|free|store|premium|essential|standard/i.test(p) ? 1 : 0);
  for (const f of films) for (const w of f.watch ?? []) {
    if (!w.logo) continue;
    const name = serviceName(w.provider), r = rank(w.provider), had = logos.get(name);
    if (!had || r < had.rank) logos.set(name, { logo: w.logo.replace("/w92/", "/w300/"), rank: r });
  }
  const services = SERVICES.filter((s) => streams.has(s)).map((s) => ({ label: s, href: q("provider", s), count: streams.get(s)!.length, logo: logos.get(s)?.logo ?? null }));

  return { decades, genres, services };
}

export async function getExplore(now = Date.now()): Promise<Explore> {
  const week = weekIndex(now);
  const start = weekStart(now);
  const [films, directors, collections, pin] = await Promise.all([
    getFilms(),
    getDirectors(),
    getCommunityCollections({ sort: "popular" }).catch(() => [] as CommunityCollection[]),
    pinnedFilmId(start),
  ]);
  const usable = films.filter((f) => !!f.poster_url);

  // Most popular: the most awarded films.
  // Known worldwide: the most awarded, no more than two from one country, so the row spans the world.
  const perPop = new Map<string, number>();
  const popularAll = [...usable].sort(byPopularity).filter((f) => {
    const c = f.countries[0] ?? "";
    const n = perPop.get(c) ?? 0;
    if (n >= 2) return false;
    perPop.set(c, n + 1);
    return true;
  });

  // Movie of the week: the pinned film, or one of the 300 most popular films that have a synopsis
  // (and a trailer, when enough do), in turn.
  const pinned = pin ? films.find((f) => f.id === pin) ?? null : null;
  const candidates = [...usable].filter(complete).sort(byPopularity).slice(0, 300);
  // The carousel shows a still with the title logo on it, so its films need both.
  const still = (f: Film) => f.stills?.[0] ?? f.backdrop_url ?? null;
  const showcase = candidates.filter((f) => f.logo_url && still(f));
  const base = showcase.length >= 30 ? showcase : candidates;
  const withTrailer = base.filter((f) => !!f.trailer_url);
  const pool = shuffled(withTrailer.length >= 52 ? withTrailer : base, (f) => f.id);
  const movieOfTheWeek = pinned ?? rotate(pool, week, 1)[0] ?? null;

  const recentAll = [...usable]
    .sort((a, b) => (b.published_at ?? b.created_at ?? "").localeCompare(a.published_at ?? a.created_at ?? ""))
    .slice(0, 40);

  // Director spotlight: eight directors a week, all with a photo and at least five films on Pheelm. Four are
  // among the best known (judged by their films' awards) and four are less known, so the row mixes both.
  const fame = (d: { films: Film[] }) => d.films.reduce((n, f) => n + wins(f) * 3 + noms(f), 0);
  const eligible = directors.filter((d) => d.in_directory !== false && !!d.photo_url && d.films.length >= 5);
  const ranked = [...eligible].sort((a, b) => fame(b) - fame(a) || a.id.localeCompare(b.id));
  const cut = Math.ceil(ranked.length / 3);
  const known = shuffled(ranked.slice(0, cut), (d) => d.id);
  const lesser = shuffled(ranked.slice(cut), (d) => d.id);
  // No more than two from one country, and never two from the same country side by side.
  const picked: typeof eligible = [];
  const perCountry = new Map<string, number>();
  const take = (pool: typeof eligible, n: number) => {
    const start = rotate(pool, week, 1)[0];
    if (!start) return;
    const from = pool.indexOf(start);
    for (let i = 0, got = 0; i < pool.length && got < n; i++) {
      const d = pool[(from + i) % pool.length];
      const c = d.country ?? `none-${d.id}`;
      if ((perCountry.get(c) ?? 0) >= 2 || picked.includes(d)) continue;
      perCountry.set(c, (perCountry.get(c) ?? 0) + 1);
      picked.push(d);
      got++;
    }
  };
  take(known, 4);
  take(lesser, 4);
  const spotlights = spread(picked, (d) => d.country ?? d.id).map(toDirectorSummary);

  // Around the world: eight countries a week, one popular film from each. Countries need at least
  // three films, so the film can change too: each country's turn takes the next of its top five.
  const byCountry = new Map<string, Film[]>();
  // A film counts for its main country (the first listed), so a co-production isn't shown as Belgian.
  for (const f of usable) { const c = f.countries[0]; if (c) byCountry.set(c, [...(byCountry.get(c) ?? []), f]); }
  const countries = shuffled([...byCountry.keys()].filter((c) => (byCountry.get(c)?.length ?? 0) >= 3), (c) => c);
  const turn = Math.floor((week * 8) / Math.max(1, countries.length));
  const used = new Set<string>();
  const aroundTheWorld = rotate(countries, week, 8).flatMap((country) => {
    const top = byCountry.get(country)!.filter((f) => !used.has(f.id)).sort(byPopularity).slice(0, 5);
    const film = top[turn % Math.max(1, top.length)];
    if (!film) return [];
    used.add(film.id);
    return [{ country, film }];
  });

  // Community watchlists: eight a week, from those with at least five films.
  const watchlists = rotate(shuffled(collections.filter((c) => c.films.length >= MIN_FILMS), (c) => c.id), week, 8);

  // The carousel: Movie of the week, then five more from the same pool, each from a different
  // country when there are enough (then any, to make up six).
  const hero = movieOfTheWeek ? [movieOfTheWeek] : [];
  const rest = pool.filter((f) => f.id !== movieOfTheWeek?.id);
  const from = rest.length ? ((week * 5) % rest.length + rest.length) % rest.length : 0;
  const order = [...rest.slice(from), ...rest.slice(0, from)];
  const countriesUsed = new Set(hero.map((f) => f.countries[0]));
  for (const f of order) {
    if (hero.length >= 6) break;
    if (countriesUsed.has(f.countries[0])) continue;
    countriesUsed.add(f.countries[0]);
    hero.push(f);
  }
  for (const f of order) { if (hero.length >= 6) break; if (!hero.includes(f)) hero.push(f); }

  // A film shows in one place only: the carousel first, then Popular, then Recently added, then Award winners.
  const seen = new Set(hero.map((f) => f.id));
  const once = (list: Film[]) => list.filter((f) => !seen.has(f.id) && (seen.add(f.id), true)).slice(0, 12);
  const popular = once(popularAll);
  const recent = once(recentAll);
  // Award winners: films that won something, a different handful each week, from different countries.
  const winnersAll = spread(rotate(shuffled(usable.filter((f) => wins(f) > 0), (f) => f.id), week, 60), (f) => f.countries[0] ?? "");
  const winners = once(winnersAll);

  return { week: start, movieOfTheWeek, pinned: !!pinned, popular, recent, winners, spotlights, aroundTheWorld, watchlists, browse: browseLinks(films), hero };
}
