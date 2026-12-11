"use client";
import Link from 'next/link';
import FilterSelect from './FilterSelect';
import type {ReactNode} from 'react';
import { Suspense, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Icon from './Icon';
import { FEEDS, type Feed } from './CollectionsToolbar';
import { openSignIn } from './SignInSheet';
import { getBrowserClient } from '@/lib/supabase/client';
import { myIds } from '@/lib/my-rows';
import { toast } from './Toast';
import DirectorCard from './DirectorCard';
import { FilmGrid } from './FilmCard';
import { PaginationControls } from './BackToTop';
import { countryName } from '@/lib/format';
import { PAGE_SIZE } from '@/lib/site';
import { buildFacets, cleanState, DIRECTOR_FILTERS, FILM_FILTERS, filterLabel, indexEntries, interpretQuery, matchesFilters, relevance, searchEntries, spellingCorrection, SORTS, stateQuery, TYPE_LABELS, unpack, type PackedEntry, type SearchEntry, type SearchKey, type SearchMode, type SearchState } from '@/lib/catalog-search';
type HistoryItem = {
    label: string;
    state: SearchState;
};
const PAGE = PAGE_SIZE;
/** Searches already sent to Admin → Searches during this visit, so each is counted once. */
const loggedMisses = new Set<string>();
let documentVisitId: string | undefined;
function SearchField({ mode, value, onChange, results, history, onClearHistory, onHistory, onSubmit, onVisit, proposal }: {
    mode: SearchMode;
    value: string;
    onChange: (q: string) => void;
    results: SearchEntry[];
    history: HistoryItem[];
    onClearHistory: () => void;
    onHistory: (s: SearchState) => void;
    onSubmit: () => void;
    onVisit: () => void;
    proposal: SearchState | null;
}) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const id = useId();
    const router = useRouter();
    const container = useRef<HTMLDivElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const options = value.trim() ? results.slice(0, 6) : [];
    const recent = value.trim() ? [] : history;
    const count = options.length + recent.length + (proposal ? 1 : 0);
    const choose = (n: number) => { if (n < 0) {
        onSubmit();
        setOpen(false);
        return;
    } if (proposal && n === 0) {
        onSubmit();
        setOpen(false);
        return;
    } const at = n - (proposal ? 1 : 0); if (value.trim()) {
        const item = options[at];
        if (item) {
            onVisit();
            router.push('/' + (mode === 'films' ? 'films' : 'directors') + '/' + item.slug);
        }
    }
    else if (recent[at]) {
        onHistory(recent[at].state);
        setOpen(false);
    } };
    // "/" or ⌘K from anywhere on the page puts the cursor in this field.
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.repeat || event.altKey) return;
            const target = event.target as HTMLElement | null;
            const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
            const command = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey);
            if (!command && !(event.key === '/' && !event.metaKey && !event.ctrlKey && !typing)) return;
            event.preventDefault();
            input.current?.focus();
            input.current?.select();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    useEffect(() => {
        const dismiss = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false); };
        document.addEventListener('pointerdown', dismiss, true);
        return () => document.removeEventListener('pointerdown', dismiss, true);
    }, []);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state from the browser or a form result after render; reviewed.
    useEffect(() => setActive(-1), [value]);
    useEffect(() => { if (open && active >= 0)
        document.getElementById(id + '-option-' + active)?.scrollIntoView({ block: 'nearest' }); }, [active, open, id]);
    return <div ref={container} className="catalog-search-control" onKeyDownCapture={e => { if (e.key === 'Tab') requestAnimationFrame(() => { if (!container.current?.contains(document.activeElement)) setOpen(false); }); }}>
  <form className="search-bar" role="search" onSubmit={e => { e.preventDefault(); choose(open ? active : -1); }}>
   <Icon name="search"/><label htmlFor={id} className="visually-hidden">Search {mode}</label>
   <input ref={input} id={id} type="search" role="combobox" aria-autocomplete="list" aria-expanded={open && count > 0} aria-controls={id + '-suggestions'} aria-activedescendant={open && active >= 0 ? id + '-option-' + active : undefined} autoComplete="off" placeholder={'Search ' + mode} value={value} maxLength={200} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={e => { onChange(e.target.value); setOpen(true); setActive(-1); }} onKeyDown={e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
        setActive(n => count ? (n < 0 ? (e.key === 'ArrowDown' ? 0 : count - 1) : (n + (e.key === 'ArrowDown' ? 1 : -1) + count) % count) : -1);
    }
    else if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
    } }}/>
   {value && <button type="button" className="catalog-clear-query" aria-label="Clear search text" onClick={() => { onChange(''); setOpen(true); setActive(-1); input.current?.focus(); }}><Icon name="close"/></button>}
  </form>
  {open && count > 0 && <div className="catalog-suggestions">
   {!value.trim() && <div className="catalog-suggestion-head"><span>Recent searches on this device</span><button type="button" className="link-button" onClick={onClearHistory}>Clear history</button></div>}
   <ul id={id + '-suggestions'} role="listbox" aria-label={value.trim() ? 'Search suggestions' : 'Recent searches'}>
    {proposal && <li id={id + '-option-0'} role="option" aria-selected={active === 0}><button type="button" className="catalog-suggestion" onClick={() => { onSubmit(); setOpen(false); }}><Icon name="filter"/><span>Use filters<span className="muted">{Object.entries(proposal).filter(([k, v]) => k !== 'q' && v).map(([k, v]) => filterLabel(k as SearchKey, v!)).join(' · ')}</span></span></button></li>}
    {options.map((item, i) => {
                const n = i + (proposal ? 1 : 0);
                return <li key={item.id} id={id + '-option-' + n} role="option" aria-selected={active === n}><Link className="catalog-suggestion" href={'/' + (mode === 'films' ? 'films' : 'directors') + '/' + item.slug} onClick={() => { onVisit(); setOpen(false); }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a 36px thumbnail in search suggestions. */}
      {item.image ? <img src={item.image} alt="" width={36} height={54}/> : <span className="catalog-suggestion-placeholder"><Icon name={mode === 'films' ? 'film' : 'user'}/></span>}<span>{item.title}<span className="muted">{item.subtitle}</span></span>
     </Link></li>;
            })}
    {recent.map((item, i) => <li key={stateQuery(item.state)} id={id + '-option-' + i} role="option" aria-selected={active === i}><button type="button" className="catalog-suggestion" onClick={() => { onHistory(item.state); setOpen(false); }}><Icon name="search"/><span>{item.label}</span></button></li>)}
   </ul>
  </div>}
 </div>;
}
function Browser({ entries: packed, mode, afterSearch }: {
    entries: PackedEntry[];
    mode: SearchMode;
    afterSearch?: ReactNode;
}) {
    // The page sends each card once; the fields the search and filters use are spread back out here.
    const entries = useMemo(() => packed.map(unpack), [packed]);
    const params = useSearchParams().toString();
    const [state, setState] = useState<SearchState>(() => cleanState(new URLSearchParams(params), mode));
    const [shown, setShown] = useState(PAGE);
    const [feed, setFeed] = useState<Feed>(() => { const f = new URLSearchParams(params).get('feed'); return f === 'following' ? f : 'all'; });
    const [followed, setFollowed] = useState<Set<string> | null>(null);
    const [shuffleSeed, setShuffleSeed] = useState(0);
    const [visitReady, setVisitReady] = useState(false);
    const [history, setHistory] = useState<HistoryItem[]>([]);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const modal = useRef<HTMLDialogElement>(null);
    const inputId = useId();
    const historyKey = 'pheelm:catalog-search:' + mode + ':v1';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state from the browser or a form result after render; reviewed.
    useEffect(() => { setState(cleanState(new URLSearchParams(params), mode)); setShown(PAGE); }, [params, mode]);
    useEffect(() => {
                documentVisitId ??= crypto.randomUUID();
        const saved = window.history.state?.pheelmFilmVisit;
        const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const restore = saved && (saved.document === documentVisitId || navigation?.type === 'back_forward') && Number.isInteger(saved.seed);
        const seed = restore ? saved.seed : crypto.getRandomValues(new Uint32Array(1))[0];
        // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state from the browser or a form result after render; reviewed.
        setShuffleSeed(seed);
        if (restore && saved.query === window.location.search) {
            setShown(Math.max(PAGE, Math.min(entries.length, Number(saved.shown) || PAGE)));
            const frame = requestAnimationFrame(() => window.scrollTo(0, Number(saved.scroll) || 0));
            setVisitReady(true);
            return () => cancelAnimationFrame(frame);
        }
        setVisitReady(true);
    }, [mode, entries.length]);
    const saveVisit = () => {
        if (!visitReady || window.location.pathname !== '/' + mode) return;
        window.history.replaceState({ ...window.history.state, pheelmFilmVisit: {
            document: documentVisitId, seed: shuffleSeed, shown, scroll: window.scrollY, query: window.location.search,
        } }, '', window.location.href);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveVisit is rebuilt each render; it should run only when these change.
    useEffect(() => { saveVisit(); }, [shuffleSeed, shown, visitReady]);
    useEffect(() => {
        window.addEventListener('pagehide', saveVisit);
        return () => window.removeEventListener('pagehide', saveVisit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveVisit is rebuilt each render; it should rebind only when these change.
    }, [shuffleSeed, shown, visitReady, mode]);
    useEffect(() => { try {
        const saved: unknown = JSON.parse(localStorage.getItem(historyKey) ?? '[]');
        if (Array.isArray(saved))
            // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state from the browser or a form result after render; reviewed.
            setHistory(saved.slice(0, 8).filter((v): v is HistoryItem => !!v && typeof v.label === 'string' && !!v.state && typeof v.state === 'object').map(v => ({ label: v.label.slice(0, 200), state: cleanState(new URLSearchParams(stateQuery(v.state)), mode) })));
    }
    catch {
        setHistory([]);
    } }, [historyKey, mode]);
    const facets = useMemo(() => buildFacets(entries), [entries]);
    const index = useMemo(() => indexEntries(entries), [entries]);
    const deferred = useDeferredValue(state);
    const rows = useMemo(() => searchEntries(index, deferred, mode, shuffleSeed), [index, deferred, mode, shuffleSeed]);
    const results = rows.map(r => r.entry).filter(e => mode !== 'directors' || feed === 'all' || (feed === 'featured' ? e.wins > 0 : !!followed?.has(e.id)));
    const feedOn = mode === 'directors' && feed !== 'all';
    const feedLabel = FEEDS.find(o => o.value === feed)?.label ?? '';
    const filters = mode === 'films' ? FILM_FILTERS : DIRECTOR_FILTERS;
    const active = filters.filter(k => state[k]);
    const proposal = useMemo(() => state.q && !index.some(i => relevance(i, state.q!) >= 900) ? interpretQuery(state.q, mode, facets) : null, [state.q, index, mode, facets]);
    const commit = (s: SearchState, withFeed: Feed = feed) => { const next = cleanState(new URLSearchParams(stateQuery(s)), mode); setState(next); setShown(PAGE); const q = stateQuery(next) + (mode === 'directors' && withFeed !== 'all' ? (stateQuery(next) ? '&' : '') + 'feed=' + withFeed : ''); window.history.replaceState(window.history.state, '', window.location.pathname + (q ? '?' + q : '')); };
    // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/immutability -- runs once on mount; chooseFeed exists by the time effects run.
    useEffect(() => { if (mode === 'directors' && feed === 'following' && !followed) void chooseFeed('following', true); }, []);
    const chooseFeed = async (next: Feed, fromLink = false) => {
        if (next === 'following') {
            let mine: Awaited<ReturnType<typeof myIds>>;
            try { mine = await myIds('follows'); }
            catch { toast.error('Your follows couldn’t be loaded. Try again.'); if (fromLink) setFeed('all'); return; }
            if (!mine) { if (fromLink) setFeed('all'); else openSignIn('signup'); return; }
            setFollowed(new Set(mine.ids));
        }
        setFeed(next); setShown(PAGE);
        const q = stateQuery(state) + (next !== 'all' ? (stateQuery(state) ? '&' : '') + 'feed=' + next : '');
        window.history.replaceState(window.history.state, '', window.location.pathname + (q ? '?' + q : ''));
    };
    const set = (key: SearchKey, value: string) => commit({ ...state, [key]: value || undefined });
    const remember = (s: SearchState) => { if (!s.q && !filters.some(k => s[k]))
        return; const label = [s.q, ...filters.filter(k => s[k]).map(k => filterLabel(k, s[k]!))].filter(Boolean).join(' · ').slice(0, 200); const next = [{ label, state: s }, ...history.filter(h => stateQuery(h.state) !== stateQuery(s))].slice(0, 8); setHistory(next); try {
        localStorage.setItem(historyKey, JSON.stringify(next));
    }
    catch { } };
    const clearHistory = () => { setHistory([]); try {
        localStorage.removeItem(historyKey);
    }
    catch { } };
    const submit = () => { const next = proposal ? { ...state, q: undefined, ...proposal } : state; commit(next); remember(next); };
    const clearFilters = () => commit({ q: state.q, sort: state.sort });
    // With text in the search box and no sort chosen, the closest matches come first.
    const sortDefault = 'shuffle';
    const correction = useMemo(() => state.q ? (rows.length > 0 && rows[0].score === 450 ? rows[0].entry.title : rows.length === 0 && !index.some(i => relevance(i, state.q!) > 0) ? spellingCorrection(index, state.q) : null) : null, [state.q, rows, index]);
    const matchingIndex = useMemo(() => filtersOpen ? index.filter(i => relevance(i, state.q ?? '') > 0) : [], [index, state.q, filtersOpen]);
    const relaxed = state.q && active.length ? searchEntries(index, { q: state.q, sort: state.sort }, mode).length : 0;
    // Words that match nothing in the whole catalogue, whatever the filters, go to Admin → Searches
    // so admins can see what people look for and Pheelm lacks. Only once the visitor has stopped
    // typing, once per search per visit; the database keeps just the words and a count.
    useEffect(() => {
        const q = state.q?.trim().toLowerCase().replace(/\s+/g, ' ') ?? '';
        if (q.length < 3 || q.length > 120 || loggedMisses.has(q) || index.some(i => relevance(i, q) > 0)) return;
        const wait = setTimeout(() => {
            loggedMisses.add(q);
            void getBrowserClient()?.rpc('log_search_miss', { q }).then(() => {}, () => {});
        }, 1500);
        return () => clearTimeout(wait);
    }, [state.q, index]);
    const options = (key: SearchKey): [
        string,
        string
    ][] => {
        if (key === 'award')
            return [['won', 'Award winners'], ['nominated', 'Award nominees']];
        if (key === 'min')
            return [['2', '2 or more'], ['3', '3 or more'], ['5', '5 or more'], ['10', '10 or more']];
        if (key in facets)
            return facets[key as keyof typeof facets].map(v => [v, key === 'country' || key === 'region' ? countryName(v) : key === 'type' ? TYPE_LABELS[v] ?? v : v]);
        return [];
    };
    const titles: Partial<Record<SearchKey, string>> = { min: 'Films in the directory', country: 'Country', decade: 'Decade', language: 'Language', genre: 'Genre', type: 'Type', provider: 'Where to watch', theme: 'Theme', rating: 'Age rating', studio: 'Studio', series: 'Series' };
    const countFor = (key: SearchKey, value: string) => matchingIndex.filter(i => matchesFilters(i.entry, { ...state, [key]: value }, mode)).length;
    const boundsInvalid = !!((state.minRuntime && state.maxRuntime && +state.minRuntime > +state.maxRuntime) || (state.from && state.to && +state.from > +state.to));
    return <div className="browser catalog-browser" data-shuffle-ready={visitReady} aria-busy={state !== deferred} onClickCapture={e => { if ((e.target as Element).closest(".film-grid a, .director-grid a"))
        { saveVisit(); remember(state); } }}>
  <div className="toolbar catalog-toolbar">
   <SearchField mode={mode} value={state.q ?? ''} onChange={q => set('q', q)} results={results} history={history} onClearHistory={clearHistory} onHistory={s => { commit(s); remember(s); }} onSubmit={submit} onVisit={() => { saveVisit(); remember(state); }} proposal={proposal}/>
   <button type="button" className={"button ghost filter-button" + (active.length || state.sort || feedOn ? " has-count" : "")} aria-haspopup="dialog" aria-controls={inputId+'-dialog'} aria-expanded={filtersOpen} onClick={() => { setFiltersOpen(true); modal.current?.showModal(); }}><Icon name="filter"/><span className="filter-label">Filters</span>{active.length + (feedOn ? 1 : 0) > 0 && <span className="badge" aria-label={active.length + (feedOn ? 1 : 0) + " active filters"}>{active.length + (feedOn ? 1 : 0)}</span>}</button>
  </div>
  {afterSearch}
  {(active.length > 0 || feedOn) && <ul className="chip-list catalog-active-filters" aria-label="Active filters">{feedOn && <li><button type="button" className="chip" aria-label={'Remove ' + feedLabel} onClick={() => chooseFeed('all')}>{feedLabel}<Icon name="close" className="x"/></button></li>}{active.map(k => <li key={k}><button type="button" className="chip" aria-label={'Remove ' + filterLabel(k, state[k]!)} onClick={() => set(k, '')}>{filterLabel(k, state[k]!)}<Icon name="close" className="x"/></button></li>)}</ul>}
  {(!!state.q?.trim() || active.length > 0) && <div className="result-bar catalog-results-summary" aria-live="polite">
   {active.length > 0 && <button type="button" className="link-button" onClick={clearFilters}>Clear</button>}
   <span className="result-count">{results.length} {results.length === 1 ? 'result' : 'results'}</span>
  </div>}
  {proposal && <div className="catalog-interpretation"><span>Search with filters: {Object.entries(proposal).filter(([k, v]) => k !== 'q' && v).map(([k, v]) => filterLabel(k as SearchKey, v!)).join(' · ')}</span><button type="button" className="button ghost" onClick={submit}>Apply filters</button></div>}
  {correction && <p className="catalog-correction">{rows.length > 0 ? 'Showing close matches. ' : ''}Did you mean <button type="button" className="link-button" onClick={() => set('q', correction)}>{correction}</button>?</p>}
  {boundsInvalid && <p className="notice error" role="alert">The minimum must be no greater than the maximum.</p>}
  {results.length ? <>
   {mode === 'films' ? <FilmGrid films={results.slice(0, shown).flatMap(e => e.film ? [e.film] : [])} priority={6}/> : <ul className="director-grid">{results.slice(0, shown).map(e => e.director && <DirectorCard key={e.id} director={e.director}/>)}</ul>}
   {shown < results.length && <PaginationControls onLoadMore={() => setShown(n => n + PAGE)} />}
  </> : <div className="empty-state"><Icon name="search" className="empty-icon"/><p>No {mode} match your search.</p><p className="muted">{relaxed ? 'Your search has ' + relaxed + ' matches without these filters.' : 'Check the spelling, try another name or remove a filter.'}</p>{active.length > 0 && <button type="button" className="button ghost" onClick={clearFilters}>Search without filters</button>}<button type="button" className="button ghost" onClick={() => commit({})}>Clear search and filters</button>{mode === 'films' && <Link href="/submit">Suggest a missing film</Link>}</div>}
  <dialog ref={modal} id={inputId+'-dialog'} className="modal catalog-filter-dialog" onClose={() => setFiltersOpen(false)} aria-labelledby={inputId + '-title'} onClick={e => { if (e.target === modal.current)
        modal.current?.close(); }}>
   <div className="modal-head"><span className="sheet-handle" aria-hidden="true"/><h2 id={inputId + '-title'}>Filters</h2><button type="button" className="icon-button" aria-label="Close filters" onClick={() => modal.current?.close()}><Icon name="close"/></button></div>
   <div className="modal-body">
    {mode === 'directors' && <fieldset className="filter-field feed-choice">
     <legend>Show</legend>
     <div className="chip-row filter-choices">{FEEDS.filter(o => o.value !== 'featured').map(o => <button key={o.value} type="button" className="button ghost" aria-pressed={feed === o.value} onClick={() => chooseFeed(o.value)}>{o.label}</button>)}</div>
    </fieldset>}
    <FilterSelect label="Sort by" value={state.sort ?? sortDefault} onChange={e => set('sort', e.target.value)}>{SORTS[mode].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</FilterSelect>
    {filters.map(k => ['year', 'from', 'to', 'minRuntime', 'maxRuntime'].includes(k) ? <label key={k} className="field filter-field">{titles[k]}<input type="number" inputMode="numeric" min={k === 'minRuntime' || k === 'maxRuntime' ? 1 : 1890} max={k === 'minRuntime' || k === 'maxRuntime' ? 9999 : 2199} key={k + ':' + (state[k] ?? '')} defaultValue={state[k] ?? ''} onBlur={e => set(k, e.target.value)} onKeyDown={e => { if (e.key === 'Enter')
        e.currentTarget.blur(); }} placeholder="Any"/></label> : <FilterSelect key={k} label={titles[k]??k} value={state[k] ?? ''} onChange={e => set(k, e.target.value)}><option value="">Any</option>{state[k] && !options(k).some(([v]) => v === state[k]) && <option value={state[k]}>{filterLabel(k, state[k]!)}</option>}{options(k).map(([v, l]) => <option key={v} value={v}>{l}{active.length > 0 ? ` (${countFor(k, v)})` : ''}</option>)}</FilterSelect>)}
   </div><div className="modal-foot"><button type="button" className="button ghost" disabled={!active.length && !state.sort && !feedOn} onClick={() => { setFeed('all'); commit({ q: state.q }, 'all'); }}>Reset</button><button type="button" className="button" onClick={() => { remember(state); modal.current?.close(); }}>Show {active.length > 0 || feedOn || state.q?.trim() ? `${results.length} ` : ''}{mode}</button></div>
  </dialog>
 </div>;
}
export default function CatalogSearch(props: {
    entries: PackedEntry[];
    fallback?:ReactNode;
    mode: SearchMode;
    afterSearch?: ReactNode;
}) {
    return <Suspense fallback={props.fallback??<p className="muted" role="status">Loading search…</p>}><Browser {...props}/></Suspense>;
}


