"use server";

import { safeInternalPath } from "@/lib/safe-navigation";
import { getViewer } from "@/lib/supabase/server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { adminClient, ownerClient } from "@/lib/admin";
import { logAdminActivity } from "@/lib/admin-activity";
import { FILM_FIELDS, PERSON_FIELDS, diff, listChange } from "@/lib/changes";
import { resolvePoster } from "@/lib/film-fields";
import { slugify } from "@/lib/format";
import { countryCode } from "@/lib/countries";
import { addFilmByTitle, importFilm, posterColour, type AddResult } from "@/lib/import";
import { probeTmdbAwards, tmdbEnabled } from "@/lib/tmdb";
import type { Award, Role, WatchOption } from "@/lib/types";
import { queueCatalogSnapshot } from "@/lib/catalog-snapshot";
import { weekStart } from "@/lib/explore";
import { SUPABASE_URL } from "@/lib/supabase/config";
import type { CastEntry, DirectorEntry } from "@/lib/own-film";

export type Result = { ok: boolean; message: string };

const str = (f: FormData, k: string, max = 5000) => String(f.get(k) ?? "").trim().slice(0, max);
const nullable = (f: FormData, k: string, max = 5000) => str(f, k, max) || null;
const int = (f: FormData, k: string) => {
  const v = str(f, k);
  return v && Number.isFinite(Number(v)) ? Math.round(Number(v)) : null;
};
const list = (f: FormData, k: string) => str(f, k).split(",").map((s) => s.trim()).filter(Boolean);
// Search keeps a five-minute shared copy of the catalog; admin saves clear it too.
const refresh = () => { queueCatalogSnapshot(); revalidatePath("/", "layout"); revalidateTag("search-public", "max"); revalidateTag("catalog-summaries", "max"); revalidateTag("watchlists", "max"); };
const fail = (e: unknown): Result => ({ ok: false, message: e instanceof Error ? e.message : "Something went wrong." });

/** Uploads an image to the public "images" bucket and returns its address. */
async function upload(db: SupabaseClient, file: FormDataEntryValue | null, folder: string): Promise<string | null> {
  if (!(file instanceof File) || !file.size) return null;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Images must be JPEG, PNG or WebP.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Images must be under 10 MB.");
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from("images").upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`Upload failed: ${error.message}.`);
  return db.storage.from("images").getPublicUrl(path).data.publicUrl;
}

// Films ---------------------------------------------------------------------------

const ROLE_ALIASES: Record<string, Role> = {
  director: "director", directors: "director", writer: "writer", screenplay: "writer", producer: "producer",
  cinematographer: "cinematographer", cinematography: "cinematographer", dp: "cinematographer",
  editor: "editor", editing: "editor", composer: "composer", music: "composer", cast: "cast", actor: "cast",
};

function parseCredits(text: string) {
  const out: { role: Role; name: string; character: string | null }[] = [];
  // Forms send line breaks as \r\n; split on either, so the "\r" never sticks to a name and every
  // line (not only the last) is read.
  for (const raw of text.split(/\r?\n|\r/)) {
    const line = raw.trim();
    const m = line.match(/^([a-z ]+?)\s*:\s*(.+)$/i);
    if (!m) continue;
    const role = ROLE_ALIASES[m[1].toLowerCase().trim()];
    if (!role) throw new Error(`Unknown role "${m[1]}". Use director, writer, producer, cinematographer, editor, composer or cast.`);
    const [name, character] = m[2].split(/\s+as\s+/);
    if (name.trim()) out.push({ role, name: name.trim(), character: character?.trim() || null });
  }
  return out;
}

/** Entries parsed from a text box, each with the extra fields of the saved entry it matches. */
function keep<T extends object>(parsed: T[], saved: T[], key: (entry: T) => string): T[] {
  const byKey = new Map(saved.map((entry) => [key(entry), entry]));
  return parsed.map((entry) => ({ ...(byKey.get(key(entry)) ?? {}), ...entry }));
}
function parseAwards(text: string): Award[] {
  return text.split(/\r?\n|\r/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const [award, category, result, year] = line.split("|").map((s) => s.trim());
    if (!award || !category || !["won", "nominated"].includes(result) || !/^\d{4}$/.test(year)) {
      throw new Error(`Award lines look like "Cannes Film Festival | Grand Prix | won | 2019". Check: ${line}`);
    }
    return { award, category, result: result as Award["result"], year: Number(year) };
  });
}

function parseWatch(text: string): WatchOption[] {
  return text.split(/\r?\n|\r/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const [provider, url, kind = "stream", region] = line.split("|").map((s) => s.trim());
    if (!provider || !/^https?:\/\//.test(url ?? "") || !["stream", "free", "rent", "buy"].includes(kind)) {
      throw new Error(`Viewing lines look like "Criterion Channel | https://… | stream | US". Check: ${line}`);
    }
    return { provider, url, kind: kind as WatchOption["kind"], ...(region ? { region: region.toUpperCase() } : {}) };
  });
}

async function personId(db: SupabaseClient, name: string) {
  const slug = slugify(name);
  const { data } = await db.from("people").select("id").eq("slug", slug).maybeSingle();
  if (data) return data.id as string;
  const { data: created, error } = await db.from("people").insert({ slug, name }).select("id").single();
  if (error || !created) throw new Error(`Couldn't add ${name}: ${error?.message}`);
  return created.id as string;
}

export async function saveFilm(_prev: Result, f: FormData): Promise<Result> {
  try {
    const db = await adminClient();
    const id = str(f, "id");
    const title = str(f, "title", 300);
    const year = int(f, "year");
    if (!title || !year) return { ok: false, message: "Every film needs a title and a year." };
    const credits = parseCredits(str(f, "credits", 20000));
    const typedCountries = list(f, "countries");
    const unknown = typedCountries.filter((c) => !countryCode(c));
    if (unknown.length) return { ok: false, message: `Countries take a name or a two-letter code, like Nigeria or NG. Check: ${unknown.join(", ")}` };
    if (!credits.some((c) => c.role === "director")) return { ok: false, message: "Add at least one director in Cast & crew, on its own line, like  director: Name" };

    // What it was: for the change history, and to keep details the text boxes don't show.
    const [{ data: before }, { data: oldCredits }] = await Promise.all([
      db.from("films").select("*").eq("id", id).maybeSingle(),
      db.from("credits").select("role, character, people(name)").eq("film_id", id).order("sort"),
    ]);
    const poster = resolvePoster({
      uploaded: await upload(db, f.get("poster_file"), "posters"),
      typed: nullable(f, "poster_url", 1000),
      previous: str(f, "previous_poster") || null,
      remove: f.get("remove_poster") === "on",
    });
    // A new poster brings its own colour, unless one was typed in.
    const typed = str(f, "color").toLowerCase();
    let color: string | null = /^#[0-9a-f]{6}$/.test(typed) ? typed : null;
    if (poster && poster !== str(f, "previous_poster") && typed === str(f, "previous_color").toLowerCase()) {
      color = (await posterColour(poster)) ?? color;
    }
    const row = {
      title,
      slug: slugify(str(f, "slug") || title),
      original_title: nullable(f, "original_title", 300),
      year,
      type: str(f, "type") || "feature",
      status: str(f, "status") === "draft" ? "draft" : "published",
      featured: f.get("featured") === "on",
      countries: [...new Set(typedCountries.map((c) => countryCode(c)!))],
      languages: list(f, "languages"),
      genres: list(f, "genres"),
      runtime: int(f, "runtime"),
      synopsis: nullable(f, "synopsis"),
      poster_url: poster,
      color,
      backdrop_url: nullable(f, "backdrop_url", 1000),
      trailer_url: nullable(f, "trailer_url", 1000),
      tmdb_id: int(f, "tmdb_id"),
      // The boxes show one line per entry; details they don't show (a service's logo, who an award
      // went to) are kept from the saved entry with the same line.
      awards: keep(parseAwards(str(f, "awards", 20000)), (before?.awards ?? []) as Award[], (a) => [a.award, a.category, a.result, a.year].join("|")),
      watch: keep(parseWatch(str(f, "watch", 20000)), (before?.watch ?? []) as WatchOption[], (w) => [w.provider, w.url, w.kind, w.region ?? ""].join("|")),
      updated_at: new Date().toISOString(),
      // Only sent when the editor showed these fields (they need the aka and note columns).
      ...(f.has("aka") ? { aka: str(f, "aka", 2000).split(";").map((s) => s.trim()).filter(Boolean) } : {}),
      ...(f.has("note") ? { note: nullable(f, "note", 600) } : {}),
    };
    const { error } = await db.from("films").update(row).eq("id", id);
    if (error) return { ok: false, message: error.code === "23505" ? "Another film already uses that address or TMDB id." : error.message };

    // Credits and collections are replaced with what's in the form, in that order, in one
    // transaction: a failure leaves the film's previous credits in place.
    const ids = await Promise.all(credits.map((c) => personId(db, c.name)));
    const { error: relError } = await db.rpc("admin_save_film_relations", {
      p_film: id,
      p_credits: credits.map((c, i) => ({ person_id: ids[i], role: c.role, character: c.character })),
      p_collections: f.getAll("collections").map(String).filter((c) => /^[0-9a-f-]{36}$/i.test(c)),
    });
    if (relError) return { ok: false, message: `Details saved, but cast & crew and collections didn't: ${relError.message}` };

    const line = (c: { role: string; name: string; character?: string | null }) => `${c.role}: ${c.name}${c.character ? ` as ${c.character}` : ""}`;
    const changes = diff(before ?? {}, row, FILM_FIELDS);
    const creditChange = listChange("Cast & crew",
      ((oldCredits ?? []) as unknown as { role: string; character: string | null; people: { name: string } | null }[]).map((c) => line({ role: c.role, name: c.people?.name ?? "", character: c.character })),
      credits.map((c) => line(c)));
    if (creditChange) changes.push(creditChange);
    await logAdminActivity(db, changes.length ? "Edited film" : "Saved film", "film", id, `${title} (${year})${changes.length ? ` · ${changes.map((c) => c.field.toLowerCase()).join(", ")}` : " · no changes"}`, changes);
    refresh();
    return { ok: true, message: row.status === "draft" ? "Saved as a draft." : "Saved and live." };
  } catch (e) {
    return fail(e);
  }
}

export async function createFilm(f: FormData) {
  const db = await adminClient();
  const title = str(f, "title", 300);
  const year = int(f, "year") ?? new Date().getFullYear();
  const director = str(f, "director", 200);
  const tmdb = int(f, "tmdb_id");
  if (!title) throw new Error("Add a title.");
  let slug = slugify(title);
  const { data: clash } = await db.from("films").select("id").eq("slug", slug).maybeSingle();
  if (clash) slug = `${slug}-${year}`;
  const { data, error } = await db.from("films").insert({ title, slug, year, status: "draft", tmdb_id: tmdb }).select("id").single();
  if (error || !data) throw new Error(error?.message ?? "Couldn't create the film.");
  if (director) await db.from("credits").insert({ film_id: data.id, person_id: await personId(db, director), role: "director", sort: 0 });
  if (tmdbEnabled && (director || tmdb)) {
    try {
      await importFilm(db, data.id);
    } catch {}
  }
  await logAdminActivity(db, "Created film draft", "film", data.id, `${title} (${year})`);
  redirect(`/admin/films/${data.id}`);
}

export async function deleteFilm(f: FormData) {
  const db = await ownerClient();
  const id = str(f, "id");
  const { data: gone, error } = await db.from("films").delete().eq("id", id).select("title, year").maybeSingle();
  if (error) throw new Error(error.message);
  await logAdminActivity(db, "Deleted film", "film", id, gone ? `${gone.title} (${gone.year})` : "");
  refresh();
  redirect("/admin/films");
}

export async function importOne(id: string): Promise<Result> {
  try {
    if (!tmdbEnabled) return { ok: false, message: "Add TMDB_API_KEY in Vercel to switch on the import." };
    const db = await adminClient();
    const message = await importFilm(db, id);
    await logAdminActivity(db, "Imported TMDB metadata", "film", id);
    refresh();
    return { ok: true, message };
  } catch (e) {
    return fail(e);
  }
}

/** Admin only: what TMDB's API answers for a film's awards, for deciding where awards should come from. */
export async function checkTmdbAwards(tmdbId: number) {
  try {
    const db = await adminClient();
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) return { ok: false as const, message: "Enter a TMDB id, like 1233413 for Sinners." };
    const results = await probeTmdbAwards(tmdbId);
    await logAdminActivity(db, "Checked TMDB for awards", "film", null, `TMDB ${tmdbId}: ${results.some((r) => r.found) ? "answered" : "no awards in the API"}`);
    return { ok: true as const, results };
  } catch (e) {
    return { ok: false as const, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/**
 * A few lines of the bulk add tool at once. Next runs one server action at a time per visitor,
 * so the batch is done here, in parallel, rather than as separate calls from the browser.
 */
export async function addMany(lines: { title: string; year: number | null }[], publish: boolean, collectionId: string | null): Promise<AddResult[]> {
  return Promise.all(lines.map((l) => addOne(l.title, l.year, publish, collectionId)));
}

/** A few films' TMDB imports at once, for the same reason. */
export async function importMany(ids: string[]): Promise<Result[]> {
  return Promise.all(ids.map((id) => importOne(id)));
}

/** One line of the bulk add tool: a title and an optional year. */
export async function addOne(title: string, year: number | null, publish: boolean, collectionId: string | null): Promise<AddResult> {
  try {
    if (!tmdbEnabled) return { status: "not-found", message: "Add TMDB_API_KEY in Vercel to switch on adding films from TMDB." };
    const db = await adminClient();
    const r = await addFilmByTitle(db, title.slice(0, 300), year, { publish, collectionId });
    if (r.status === "added") {
      await logAdminActivity(db, publish ? "Added and published film from TMDB" : "Added film draft from TMDB", "film", r.id ?? null, `${title.slice(0, 200)}${year ? ` (${year})` : ""}`);
      refresh();
    }
    return r;
  } catch (e) {
    return { status: "not-found", message: `${title}: ${e instanceof Error ? e.message : "something went wrong."}` };
  }
}

// People ----------------------------------------------------------------------------

export async function savePerson(_prev: Result, f: FormData): Promise<Result> {
  try {
    const db = await adminClient();
    const name = str(f, "name", 200);
    if (!name) return { ok: false, message: "Add a name." };
    const photo = (await upload(db, f.get("photo_file"), "people")) ?? nullable(f, "photo_url", 1000);
    const { data: before } = await db.from("people").select("*").eq("id", str(f, "id")).maybeSingle();
    const row = {
      name,
      slug: slugify(str(f, "slug") || name),
      country: nullable(f, "country", 2)?.toUpperCase() ?? null,
      birth_year: int(f, "birth_year"),
      bio: nullable(f, "bio", 5000),
      photo_url: photo,
      tmdb_id: int(f, "tmdb_id"),
      ...(f.has("has_in_directory") ? { in_directory: f.get("in_directory") === "on" } : {}),
    };
    const { error } = await db.from("people").update(row).eq("id", str(f, "id"));
    if (error) return { ok: false, message: error.code === "23505" ? "Someone else already uses that address or TMDB id." : error.message };
    const changes = diff(before ?? {}, row, PERSON_FIELDS);
    await logAdminActivity(db, changes.length ? "Edited person" : "Saved person", "person", str(f, "id"), `${name}${changes.length ? ` · ${changes.map((c) => c.field.toLowerCase()).join(", ")}` : " · no changes"}`, changes);
    refresh();
    return { ok: true, message: "Saved." };
  } catch (e) {
    return fail(e);
  }
}

/** Moves an image a filmmaker uploaded into the catalog's bucket; links to other sites are kept as given. */
async function adoptImage(db: SupabaseClient, url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  const prefix = `${SUPABASE_URL}/storage/v1/object/public/submission-images/`;
  if (!url.startsWith(prefix)) return url;
  const to = `submissions/${crypto.randomUUID()}.webp`;
  const { error } = await db.storage.from("submission-images").copy(url.slice(prefix.length), to, { destinationBucket: "images" });
  return error ? url : db.storage.from("images").getPublicUrl(to).data.publicUrl;
}

/**
 * Fills a new draft with what the filmmaker sent: the film's details, credits (with photos),
 * awards, where to watch and stills, and each director's bio, portrait and dates. People who are
 * already in the catalog keep what they have; only their empty fields are filled. A line that
 * can't be read is skipped and reported, so one typo never blocks the draft.
 */
async function applySubmissionDetails(db: SupabaseClient, filmId: string, d: Record<string, unknown>): Promise<string[]> {
  const notes: string[] = [];
  const text = (k: string) => (typeof d[k] === "string" ? (d[k] as string).trim() : "");
  const attempt = async (what: string, run: () => Promise<unknown>) => {
    try { await run(); } catch (e) { notes.push(`${what}: ${e instanceof Error ? e.message : "failed"}`); }
  };
  const stringList = (v: unknown) => (typeof v === "string" ? v.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : []);

  await attempt("Film details", async () => {
    const countries = stringList(d.countries).map((c) => countryCode(c)).filter((c): c is string => Boolean(c));
    const awards: Award[] = [];
    const watch: WatchOption[] = [];
    for (const [what, run] of [["Awards", () => awards.push(...parseAwards(text("awards")))], ["Where to watch", () => watch.push(...parseWatch(text("watch")))]] as const) {
      try { run(); } catch (e) { notes.push(`${what}: ${e instanceof Error ? e.message : "couldn't be read"}`); }
    }
    for (const dir of (Array.isArray(d.directors) ? d.directors : []) as DirectorEntry[]) {
      try { awards.push(...parseAwards(dir.awards ?? "")); } catch (e) { notes.push(`${dir.name}'s awards: ${e instanceof Error ? e.message : "couldn't be read"}`); }
    }
    const stills = await Promise.all((Array.isArray(d.stills) ? (d.stills as string[]) : []).map((u) => adoptImage(db, u)));
    const row: Record<string, unknown> = {
      ...(text("original_title") ? { original_title: text("original_title") } : {}),
      ...(["feature", "documentary", "short", "animation"].includes(text("type")) ? { type: text("type") } : {}),
      ...(typeof d.runtime === "number" ? { runtime: d.runtime } : {}),
      ...(countries.length ? { countries: [...new Set(countries)] } : {}),
      ...(stringList(d.languages).length ? { languages: stringList(d.languages) } : {}),
      ...(stringList(d.genres).length ? { genres: stringList(d.genres) } : {}),
      ...(text("synopsis") ? { synopsis: text("synopsis") } : {}),
      ...(text("poster") ? { poster_url: await adoptImage(db, text("poster")) } : {}),
      ...(text("backdrop") ? { backdrop_url: await adoptImage(db, text("backdrop")) } : {}),
      ...(text("trailer") ? { trailer_url: text("trailer") } : {}),
      ...(awards.length ? { awards } : {}),
      ...(watch.length ? { watch } : {}),
      ...(stills.length ? { stills: stills.filter(Boolean) } : {}),
    };
    if (Object.keys(row).length) {
      const { error } = await db.from("films").update(row).eq("id", filmId);
      if (error) throw new Error(error.message);
    }
    // These two need the aka and note columns, which not every database has.
    const extra = { ...(text("aka") ? { aka: text("aka").split(";").map((x) => x.trim()).filter(Boolean) } : {}), ...(text("note") ? { note: text("note").slice(0, 600) } : {}) };
    if (Object.keys(extra).length) await db.from("films").update(extra).eq("id", filmId);
  });

  await attempt("Cast and crew", async () => {
    let credits: { role: Role; name: string; character: string | null; photo?: string | null; bio?: string | null; born?: string | null; birthplace?: string | null; instagram?: string | null }[] = [];
    try { credits = parseCredits(text("credits")); } catch (e) { notes.push(`Credits: ${e instanceof Error ? e.message : "couldn't be read"}`); }
    credits.push(...((Array.isArray(d.cast) ? d.cast : []) as CastEntry[]).map((c) => ({ role: c.role, name: c.name, character: c.character, photo: c.photo, bio: c.bio, born: c.born, birthplace: c.birthplace, instagram: c.instagram })));
    const seen = new Set<string>();
    const { data: existing } = await db.from("credits").select("person_id, role").eq("film_id", filmId);
    for (const c of existing ?? []) seen.add(`${c.person_id}|${c.role}`);
    let sort = existing?.length ?? 0;
    for (const c of credits) {
      const person = await personId(db, c.name);
      if (!seen.has(`${person}|${c.role}`)) {
        seen.add(`${person}|${c.role}`);
        const { error } = await db.from("credits").insert({ film_id: filmId, person_id: person, role: c.role, character: c.character, sort: sort++ });
        if (error) throw new Error(error.message);
      }
      await fillPerson(db, person, { photo_url: await adoptImage(db, c.photo), bio: c.bio, born: c.born, birthplace: c.birthplace, instagram: c.instagram, birth_year: c.born ? Number(c.born.slice(0, 4)) : null });
    }
  });

  await attempt("Directors", async () => {
    for (const dir of (Array.isArray(d.directors) ? d.directors : []) as DirectorEntry[]) {
      const person = await personId(db, dir.name);
      const { data: has } = await db.from("credits").select("person_id").eq("film_id", filmId).eq("person_id", person).eq("role", "director").maybeSingle();
      if (!has) await db.from("credits").insert({ film_id: filmId, person_id: person, role: "director", sort: 0 });
      await fillPerson(db, person, {
        bio: dir.bio, photo_url: await adoptImage(db, dir.photo), born: dir.born, died: dir.died,
        birthplace: dir.birthplace, instagram: dir.instagram,
        birth_year: dir.born ? Number(dir.born.slice(0, 4)) : null,
      });
    }
  });
  return notes;
}

/** Sets a person's fields that are still empty; what the catalog already has wins. */
async function fillPerson(db: SupabaseClient, id: string, values: Record<string, string | number | null | undefined>) {
  const wanted = Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!wanted.length) return;
  const { data: current } = await db.from("people").select("*").eq("id", id).maybeSingle();
  const patch = Object.fromEntries(wanted.filter(([k]) => current && k in current && (current[k] === null || current[k] === ""))) ;
  if (Object.keys(patch).length) await db.from("people").update(patch).eq("id", id);
}

// Submissions ---------------------------------------------------------------------------------

export async function reviewSubmission(f: FormData) {
  const db = await adminClient();
  const id = str(f, "id");
  const decision = str(f, "decision");
  if (decision !== "approve" && decision !== "reject") throw new Error("Choose approve or reject.");
  const reviewNote = nullable(f, "review_note", 1500);
  const reviewer = await getViewer(db);
  const { data: s, error: loadError } = await db.from("submissions").select("*").eq("id", id).single();
  if (loadError || !s || s.status !== "pending") throw new Error("This submission is no longer pending.");

  if (decision === "approve") {
    // Create the draft first: a failed film creation must not silently approve a submission.
    const year = s.year ?? new Date().getFullYear();
    let slug = slugify(s.title);
    if ((await db.from("films").select("id").eq("slug", slug).maybeSingle()).data) slug = `${slug}-${year}`;
    if ((await db.from("films").select("id").eq("slug", slug).maybeSingle()).data) slug = `${slug}-${crypto.randomUUID().slice(0, 8)}`;
    const { data: film, error: filmError } = await db.from("films").insert({
      title: s.title, slug, year, status: "draft",
    }).select("id").single();
    if (filmError || !film) throw new Error(filmError?.message ?? "Could not create draft.");
    if (s.director?.trim()) {
      // "Director" can list several people, separated by commas.
      const names = [...new Set((s.kind === "own" ? s.director.split(",") : [s.director]).map((n: string) => n.trim()).filter(Boolean))] as string[];
      for (const [i, name] of names.entries()) {
        const person = await personId(db, name);
        const { error: creditError } = await db.from("credits").insert({ film_id: film.id, person_id: person, role: "director", sort: i });
        if (creditError) throw new Error(creditError.message);
      }
    }
    if (tmdbEnabled && s.director?.trim()) {
      try { await importFilm(db, film.id); } catch (error) { console.error("Submitted film metadata import:", error); }
    }
    // The filmmaker's own details go on after the metadata import, so what they sent wins.
    const notes = s.kind === "own" && s.details ? await applySubmissionDetails(db, film.id, s.details as Record<string, unknown>) : [];
    const { error: updateError } = await db.from("submissions").update({
      status: "approved", reviewed_at: new Date().toISOString(),
      review_note: reviewNote, reviewed_by: reviewer?.id ?? null, film_id: film.id,
    }).eq("id", id);
    if (updateError) throw new Error(updateError.message);
    await logAdminActivity(db, "Approved submission", "submission", id, notes.length ? `${s.title} · skipped: ${notes.join("; ")}`.slice(0, 600) : s.title);
    refresh();
    redirect(`/admin/films/${film.id}`);
  }

  const { error: updateError } = await db.from("submissions").update({
    status: "rejected", reviewed_at: new Date().toISOString(),
    review_note: reviewNote, reviewed_by: reviewer?.id ?? null,
  }).eq("id", id);
  if (updateError) throw new Error(updateError.message);
  await logAdminActivity(db, "Rejected submission", "submission", id, s.title);
  revalidatePath("/admin/submissions");
}

/** Staff-picks, features or hides a member's collection (or undoes it). */
export async function setListFlag(f: FormData) {
  const db = await adminClient();
  const raw = String(f.get("field"));
  const field = raw === "staff_pick" || raw === "featured" ? raw : "hidden";
  const id = String(f.get("id"));
  const { error } = await db.from("lists").update({ [field]: f.get("value") === "true" }).eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActivity(db, "Updated watchlist", "collection", id, `${field}: ${f.get("value")}`);
  revalidatePath("/admin/community");
  revalidatePath("/watchlists");
  revalidatePath(`/c/${id}`);
  revalidatePath("/watchlists/[slug]", "page");
  revalidatePath("/sitemap.xml");
  revalidatePath("/");
  const back = String(f.get("back") ?? "");
  const destination = safeInternalPath(back);
  if (destination) redirect(destination);
}

/** Makes a member an admin, or takes it away. Only the owner can. */
export async function setAdmin(f: FormData) {
  const db = await ownerClient();
  const id = String(f.get("id"));
  const { error } = await db.rpc("set_admin", { who: id, make: f.get("make") === "true" });
  if (error) throw new Error(error.message);
  await logAdminActivity(db, f.get("make") === "true" ? "Granted admin role" : "Revoked admin role", "member", id);
  revalidatePath("/admin/members");
}

/** Dismisses a report once it's been dealt with. */
export async function resolveCommentReport(f: FormData) {
  const db = await adminClient();
  const id = String(f.get("id"));
  const { error } = await db.from("comment_reports").update({ resolved: true }).eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActivity(db, "Dismissed comment report", "comment", id);
  revalidatePath("/admin/community");
}

/** Removes a reported comment (it stays as "Comment removed" if it has replies) and closes its reports. */
export async function removeReportedComment(f: FormData) {
  const db = await adminClient();
  const commentId = String(f.get("comment_id"));
  const { error: removalError } = await db.rpc("remove_comment", { cid: commentId });
  if (removalError) throw new Error(removalError.message);
  const { error: reportError } = await db.from("comment_reports").update({ resolved: true }).eq("comment_id", commentId);
  if (reportError) throw new Error(reportError.message);
  await logAdminActivity(db, "Removed reported comment", "comment", commentId);
  revalidatePath("/admin/community");
}

export async function resolveReport(f: FormData) {
  const db = await adminClient();
  const id = String(f.get("id"));
  const { error } = await db.from("list_reports").update({ resolved: true }).eq("id", id);
  if (error) throw new Error(error.message);
  await logAdminActivity(db, "Dismissed watchlist report", "collection", id);
  revalidatePath("/admin/community");
}

/** Pins a film as this week's Movie of the week on Explore (or clears the pin), until next Monday. */
export async function pinMovieOfTheWeek(filmId: string, pin: boolean) {
  try {
    const db = await adminClient();
    const week = weekStart();
    const { data: film } = await db.from("films").select("id, title, status").eq("id", filmId).maybeSingle();
    if (!film) return { ok: false as const, message: "That film wasn’t found." };
    if (pin && film.status !== "published") return { ok: false as const, message: "Publish the film first." };
    const { error } = pin
      ? await db.from("explore_pins").upsert({ week, film_id: filmId }, { onConflict: "week" })
      : await db.from("explore_pins").delete().eq("week", week).eq("film_id", filmId);
    if (error) throw error;
    await logAdminActivity(db, pin ? "Pinned movie of the week" : "Unpinned movie of the week", "film", filmId, `${film.title} · week of ${week}`);
    revalidatePath("/explore");
    return { ok: true as const, week };
  } catch (e) {
    return { ok: false as const, message: e instanceof Error ? e.message : "Something went wrong." };
  }
}
