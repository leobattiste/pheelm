import type { Role } from "@/lib/types";

/** The roles a filmmaker can give someone, as the dropdown shows them. */
export const OWN_FILM_ROLES: { value: Role; label: string }[] = [
  { value: "cast", label: "Cast" },
  { value: "writer", label: "Writer" },
  { value: "producer", label: "Producer" },
  { value: "cinematographer", label: "Cinematographer" },
  { value: "editor", label: "Editor" },
  { value: "composer", label: "Composer" },
];

export const LIMITS = { cast: 60, directors: 4, stills: 12, links: 8, awards: 12 };

export type Link = { label: string; url: string };
export type CastEntry = { name: string; role: Role; character: string | null; photo: string | null; bio: string | null; born: string | null; birthplace: string | null; instagram: string | null; website: string | null };
export type DirectorEntry = {
  name: string;
  photo: string | null;
  bio: string | null;
  born: string | null;
  died: string | null;
  birthplace: string | null;
  instagram: string | null;
  website: string | null;
  awards: string | null;
};
export type OwnFilmExtras = { cast: CastEntry[]; directors: DirectorEntry[]; stills: string[]; links: Link[] };

type Raw = Record<string, unknown>;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isLink = (v: string) => /^https?:\/\/\S+$/i.test(v);
const isDate = (v: string) => /^\d{4}(-\d{2}-\d{2})?$/.test(v);

class Invalid extends Error {}

function link(v: unknown, what: string): string | null {
  const s = text(v, 500);
  if (!s) return null;
  if (!isLink(s)) throw new Invalid(`${what} needs a link starting with https://`);
  return s;
}

function stills(v: unknown, what: string): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((s) => link(s, what)).filter((s): s is string => Boolean(s)).slice(0, LIMITS.stills);
}

/**
 * The cast, directors and stills a filmmaker added with the repeatable fields. Returns an error
 * message in plain words for the first thing that's wrong, or the cleaned-up entries. Empty rows
 * are dropped, never rejected: adding a row and leaving it blank is not a mistake.
 */
export function parseOwnFilmExtras(json: string): { ok: true; value: OwnFilmExtras } | { ok: false; message: string } {
  let data: Raw;
  try {
    const parsed = json ? JSON.parse(json) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
    data = parsed as Raw;
  } catch {
    return { ok: false, message: "The cast and directors couldn't be read. Reload the page and try again." };
  }
  try {
    const roles = new Set<string>(OWN_FILM_ROLES.map((r) => r.value));
    const cast: CastEntry[] = (Array.isArray(data.cast) ? (data.cast as Raw[]) : []).slice(0, LIMITS.cast).flatMap((c) => {
      const name = text(c?.name, 200);
      const character = text(c?.character, 200) || null;
      const photo = link(c?.photo, `${name || "A cast photo"}'s photo`);
      if (!name) {
        if (character || photo) throw new Invalid("Every cast or crew member needs a name.");
        return [];
      }
      const role = text(c?.role, 30);
      if (!roles.has(role)) throw new Invalid(`Choose a role for ${name}.`);
      const born = text(c?.born, 10);
      if (born && !isDate(born)) throw new Invalid(`${name}'s birth date looks like 1975 or 1975-04-23.`);
      return [{
        name, role: role as Role, character: role === "cast" ? character : null, photo,
        bio: text(c?.bio, 3000) || null, born: text(c?.born, 10) || null, birthplace: text(c?.birthplace, 200) || null, instagram: text(c?.instagram, 100).replace(/^@/, "") || null, website: link(c?.website, `${name}'s website`),
      }];
    });

    const directors: DirectorEntry[] = (Array.isArray(data.directors) ? (data.directors as Raw[]) : []).slice(0, LIMITS.directors).flatMap((d) => {
      const name = text(d?.name, 200);
      const filled = ["bio", "born", "died", "birthplace", "instagram", "website", "awards", "photo"].some((k) => text(d?.[k], 3000))
;
      if (!name) {
        if (filled) throw new Invalid("Add the director's name for the details you filled in.");
        return [];
      }
      const born = text(d?.born, 10) || null;
      const died = text(d?.died, 10) || null;
      if ((born && !isDate(born)) || (died && !isDate(died))) throw new Invalid(`${name}'s dates look like 1975 or 1975-04-23.`);
      const awards = text(d?.awards, 2000) || null;
      if (awards && awards.split(/\r?\n/).filter((l) => l.trim()).length > LIMITS.awards) throw new Invalid(`List up to ${LIMITS.awards} awards for ${name}.`);
      return [{
        name,
        photo: link(d?.photo, `${name}'s photo`),
        bio: text(d?.bio, 3000) || null,
        born, died,
        birthplace: text(d?.birthplace, 200) || null,
        instagram: text(d?.instagram, 100).replace(/^@/, "") || null,
        website: link(d?.website, `${name}'s website`),
        awards,
      }];
    });
    const links = (Array.isArray(data.links) ? (data.links as Raw[]) : []).slice(0, LIMITS.links).flatMap((l) => {
      const url = link(l?.url, "Film links");
      return url ? [{ label: text(l?.label, 80) || new URL(url).hostname.replace(/^www\./, ""), url }] : [];
    });
    return { ok: true, value: { cast, directors, stills: stills(data.stills, "Stills"), links } };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, message: e.message };
    throw e;
  }
}
