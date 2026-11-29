"use client";
import EmailInput from "@/components/EmailInput";

import { useActionState, useRef, useState } from "react";
import ImageField from "./ImageField";
import { LIMITS, OWN_FILM_ROLES } from "@/lib/own-film";
import { submitOwnFilm, type SubmitState } from "../actions";
import { useResultToast } from "@/components/Toast";

type Cast = { key: number; name: string; role: string; character: string; photo: string };
type Link = { key: number; label: string; url: string };
type Director = {
  key: number; name: string; photo: string; bio: string; born: string; died: string; birthplace: string;
  imdb: string; instagram: string; website: string; awards: string; links: Link[]; stills: { key: number; url: string }[];
};

/** Rows and blocks the filmmaker can add and remove; the form sends them as one JSON field. */
function useRows<T extends { key: number }>(initial: T[]) {
  const next = useRef(100);
  const [rows, setRows] = useState<T[]>(initial);
  return {
    rows,
    add: (row: Omit<T, "key">) => setRows((r) => [...r, { ...row, key: next.current++ } as T]),
    update: (key: number, patch: Partial<T>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x))),
    remove: (key: number) => setRows((r) => r.filter((x) => x.key !== key)),
  };
}

const blankDirector = (): Omit<Director, "key"> => ({ name: "", photo: "", bio: "", born: "", died: "", birthplace: "", imdb: "", instagram: "", website: "", awards: "", links: [], stills: [] });

/**
 * A filmmaker's own film, in the order a film page shows it: the film, its story, poster and
 * trailer, the people who made it, awards and where to watch, then who's sending it.
 */
export default function OwnFilmForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState<SubmitState, FormData>(submitOwnFilm, { ok: false, message: "" });
  useResultToast(state);
  const [poster, setPoster] = useState("");
  const [backdrop, setBackdrop] = useState("");
  const stills = useRows<{ key: number; url: string }>([]);
  const cast = useRows<Cast>([{ key: 1, name: "", role: "cast", character: "", photo: "" }]);
  const directors = useRows<Director>([{ key: 1, ...blankDirector() }]);
  const structured = JSON.stringify({
    stills: stills.rows.map((x) => x.url),
    cast: cast.rows.map(({ name, role, character, photo }) => ({ name, role, character, photo })),
    directors: directors.rows.map(({ key: _key, links, stills: ds, ...d }) => ({ ...d, links: links.map(({ label, url }) => ({ label, url })), stills: ds.map((x) => x.url) })),
  });

  if (state.ok) {
    return (
      <div className="form">
        <p className="notice ok" role="status">{state.message}</p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load gives a clean, empty form. */}
        <a className="button ghost" href="/submit/your-film">Submit another film</a>
      </div>
    );
  }

  return (
    <form action={action} className="form own-film-form">
      <input type="hidden" name="structured" value={structured} />
      <fieldset>
        <legend>The film</legend>
        <label className="field">Title<input name="title" required maxLength={200} /></label>
        <label className="field">
          Original title <span className="hint">If it&rsquo;s known by another title in its own language</span>
          <input name="original_title" maxLength={200} />
        </label>
        <label className="field">Also known as <span className="hint">Other titles, separated by semicolons</span><input name="aka" maxLength={500} /></label>
        <label className="field">Film type<select name="type" defaultValue="feature"><option value="feature">Feature</option><option value="documentary">Documentary</option><option value="short">Short</option><option value="animation">Animation</option></select></label>
        <div className="form-row">
          <label className="field">Director <span className="hint">Separate several with commas</span><input name="director" required maxLength={300} /></label>
          <label className="field">Year<input name="year" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} /></label>
        </div>
        <div className="form-row">
          <label className="field">Runtime <span className="hint">Minutes</span><input name="runtime" inputMode="numeric" pattern="[0-9]{1,4}" maxLength={4} minLength={1} /></label>
          <label className="field">Countries<input name="countries" maxLength={300} placeholder="Nigeria, United Kingdom" /></label>
        </div>
        <div className="form-row">
          <label className="field">Languages<input name="languages" maxLength={300} placeholder="Yoruba, English" /></label>
          <label className="field">Genres<input name="genres" maxLength={300} placeholder="Drama, Documentary" /></label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Story</legend>
        <label className="field">Introduction <span className="hint">A short explanation of the film and why it matters</span><textarea name="note" maxLength={2000} rows={3} /></label>
        <label className="field">
          Synopsis <span className="hint">Two or three sentences, as you&rsquo;d want it on the film&rsquo;s page</span>
          <textarea name="synopsis" maxLength={3000} rows={5} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Poster and trailer</legend>
        <ImageField label="Poster" hint="Upload or link, at least 1000 pixels tall" kind="poster" value={poster} onChange={setPoster} />
        <input type="hidden" name="poster" value={poster} />
        <ImageField label="Backdrop image" hint="A wide still from the film" kind="still" value={backdrop} onChange={setBackdrop} />
        <input type="hidden" name="backdrop" value={backdrop} />
        <label className="field">Trailer <span className="hint">YouTube or Vimeo</span><input name="trailer" type="url" placeholder="https://" maxLength={500} /></label>
        <label className="field">Website or press kit<input name="website" type="url" placeholder="https://" maxLength={500} /></label>
      </fieldset>

      <fieldset>
        <legend>Stills from the film</legend>
        {stills.rows.map((x, i) => (
          <div className="repeat-row" key={x.key}>
            <ImageField label={`Still ${i + 1}`} kind="still" value={x.url} onChange={(url) => stills.update(x.key, { url })} />
            <button type="button" className="button quiet small" onClick={() => stills.remove(x.key)}>Remove still</button>
          </div>
        ))}
        {stills.rows.length < LIMITS.stills ? <button type="button" className="button ghost small" onClick={() => stills.add({ url: "" })}>Add a still</button> : null}
      </fieldset>

      <fieldset>
        <legend>Cast and crew</legend>
        <p className="hint">Add everyone who should be credited, one row each. Photos are optional.</p>
        {cast.rows.map((c, i) => (
          <div className="repeat-row card-row" key={c.key}>
            <div className="form-row">
              <label className="field">Name<input value={c.name} maxLength={200} onChange={(e) => cast.update(c.key, { name: e.target.value })} aria-label={`Name, person ${i + 1}`} /></label>
              <label className="field">Role
                <select value={c.role} onChange={(e) => cast.update(c.key, { role: e.target.value })} aria-label={`Role, person ${i + 1}`}>
                  {OWN_FILM_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
            </div>
            {c.role === "cast" ? <label className="field">Character<input value={c.character} maxLength={200} onChange={(e) => cast.update(c.key, { character: e.target.value })} /></label> : null}
            <ImageField label="Photo" kind="photo" value={c.photo} onChange={(photo) => cast.update(c.key, { photo })} />
            {cast.rows.length > 1 ? <button type="button" className="button quiet small" onClick={() => cast.remove(c.key)}>Remove {c.name || "this person"}</button> : null}
          </div>
        ))}
        {cast.rows.length < LIMITS.cast ? <button type="button" className="button ghost small" onClick={() => cast.add({ name: "", role: "cast", character: "", photo: "" })}>Add another person</button> : null}
      </fieldset>

      <fieldset>
        <legend>Directors</legend>
        <p className="hint">Add what you&rsquo;d like on each director&rsquo;s page. Names should match the Director field above.</p>
        {directors.rows.map((d, i) => (
          <div className="repeat-row card-row" key={d.key}>
            <label className="field">Name<input value={d.name} maxLength={200} onChange={(e) => directors.update(d.key, { name: e.target.value })} aria-label={`Director ${i + 1} name`} /></label>
            <ImageField label="Photo" kind="photo" value={d.photo} onChange={(photo) => directors.update(d.key, { photo })} />
            <label className="field">Bio<textarea value={d.bio} rows={4} maxLength={3000} onChange={(e) => directors.update(d.key, { bio: e.target.value })} /></label>
            <div className="form-row">
              <label className="field">Born <span className="hint">1975 or 1975-04-23</span><input value={d.born} maxLength={10} onChange={(e) => directors.update(d.key, { born: e.target.value })} /></label>
              <label className="field">Died <span className="hint">If applicable</span><input value={d.died} maxLength={10} onChange={(e) => directors.update(d.key, { died: e.target.value })} /></label>
            </div>
            <label className="field">Birthplace<input value={d.birthplace} maxLength={200} onChange={(e) => directors.update(d.key, { birthplace: e.target.value })} /></label>
            <div className="form-row">
              <label className="field">IMDb ID <span className="hint">Like nm0000229</span><input value={d.imdb} maxLength={30} onChange={(e) => directors.update(d.key, { imdb: e.target.value })} /></label>
              <label className="field">Instagram<input value={d.instagram} maxLength={100} placeholder="@name" onChange={(e) => directors.update(d.key, { instagram: e.target.value })} /></label>
            </div>
            <label className="field">Website<input type="url" value={d.website} maxLength={500} placeholder="https://" onChange={(e) => directors.update(d.key, { website: e.target.value })} /></label>
            <label className="field">Awards <span className="hint">One per line: award | category | won or nominated | year</span><textarea value={d.awards} rows={3} maxLength={2000} onChange={(e) => directors.update(d.key, { awards: e.target.value })} /></label>
            <div className="field">
              <span>Links <span className="hint">Interviews, articles, portfolio</span></span>
              {d.links.map((l) => (
                <div className="form-row" key={l.key}>
                  <input aria-label="Link label" value={l.label} maxLength={80} placeholder="Label" onChange={(e) => directors.update(d.key, { links: d.links.map((x) => (x.key === l.key ? { ...x, label: e.target.value } : x)) })} />
                  <input aria-label="Link address" type="url" value={l.url} maxLength={500} placeholder="https://" onChange={(e) => directors.update(d.key, { links: d.links.map((x) => (x.key === l.key ? { ...x, url: e.target.value } : x)) })} />
                  <button type="button" className="button quiet small" onClick={() => directors.update(d.key, { links: d.links.filter((x) => x.key !== l.key) })}>Remove link</button>
                </div>
              ))}
              {d.links.length < LIMITS.links ? <button type="button" className="button ghost small" onClick={() => directors.update(d.key, { links: [...d.links, { key: Date.now() + d.links.length, label: "", url: "" }] })}>Add a link</button> : null}
            </div>
            <div className="field">
              <span>Stills <span className="hint">Photos from their work or behind the scenes</span></span>
              {d.stills.map((x, n) => (
                <div className="repeat-row" key={x.key}>
                  <ImageField label={`Still ${n + 1}`} kind="still" value={x.url} onChange={(url) => directors.update(d.key, { stills: d.stills.map((y) => (y.key === x.key ? { ...y, url } : y)) })} />
                  <button type="button" className="button quiet small" onClick={() => directors.update(d.key, { stills: d.stills.filter((y) => y.key !== x.key) })}>Remove still</button>
                </div>
              ))}
              {d.stills.length < LIMITS.stills ? <button type="button" className="button ghost small" onClick={() => directors.update(d.key, { stills: [...d.stills, { key: Date.now() + d.stills.length, url: "" }] })}>Add a still</button> : null}
            </div>
            {directors.rows.length > 1 ? <button type="button" className="button quiet small" onClick={() => directors.remove(d.key)}>Remove {d.name || "this director"}</button> : null}
          </div>
        ))}
        {directors.rows.length < LIMITS.directors ? <button type="button" className="button ghost small" onClick={() => directors.add(blankDirector())}>Add another director</button> : null}
      </fieldset>

      <fieldset>
        <legend>Awards and festivals</legend>
        <label className="field">
          Festivals, prizes and nominations <span className="hint">One per line: festival or award, category, won or nominated, and year</span>
          <textarea name="awards" maxLength={2000} rows={4} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Where to watch</legend>
        <label className="field">
          Streaming, rental or screenings <span className="hint">One per line: service, film link, stream/rent/buy/free, and available country</span>
          <textarea name="watch" maxLength={2000} rows={3} />
        </label>
      </fieldset>

      <fieldset>
        <legend>About you</legend>
        <div className="form-row">
          <label className="field">Your name<input name="name" maxLength={200} autoComplete="name" /></label>
          <label className="field">Your role on the film<input name="role" maxLength={200} placeholder="Director, producer…" /></label>
        </div>
        <label className="field">Email <span className="hint">We&rsquo;ll write here when we&rsquo;ve reviewed it</span><EmailInput name="email"  required defaultValue={email} autoComplete="email" /></label>
        <label className="check">
          <input type="checkbox" name="rights" required /> I made this film or have the right to submit it.
        </label>
      </fieldset>

      <button className="button" type="submit" disabled={pending}>{pending ? "Sending…" : "Submit your film"}</button>
    </form>
  );
}
