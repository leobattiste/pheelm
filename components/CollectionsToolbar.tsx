"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SORTS, type Sort } from "@/lib/collection-sorts";
import Icon from "./Icon";
import { openSignIn } from "./SignInSheet";

export type Feed = "all" | "featured" | "following";
export const FEEDS: { value: Feed; label: string }[] = [
  { value: "all", label: "All" },
  { value: "featured", label: "Featured" },
  { value: "following", label: "Following" },
];

/** The Watchlists page's bar: the feed (All, Featured, Following) and a dropdown to sort it. */
export default function CollectionsToolbar({ signedIn, feed, sort }: { signedIn: boolean; feed: Feed; sort: Sort }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();

  const go = (next: { feed?: Feed; sort?: Sort }) => {
    const p = new URLSearchParams(params.toString());
    const f = next.feed ?? feed;
    const o = next.sort ?? sort;
    if (f === "all") p.delete("feed"); else p.set("feed", f);
    if (o === "popular") p.delete("sort"); else p.set("sort", o);
    p.delete("show");
    const q = p.toString();
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  };

  return (
    <div className="toolbar collections-toolbar">
      <div className="feed-tabs" role="group" aria-label="Watchlists to show">
        {FEEDS.map((o) => (
          <button
            key={o.value}
            type="button"
            className={`chip${o.value === "all" ? " feed-all" : ""}`}
            aria-pressed={feed === o.value}
            onClick={() => {
              if (o.value === "following" && !signedIn) { openSignIn("signup"); return; }
              go({ feed: o.value });
            }}
          >
            {o.label}
          </button>
        ))}
      </div>
      {/* The phone's own dropdown opens over the sort button. */}
      <label className="button ghost filter-button sort-select">
        <Icon name="sort" />
        <span className="filter-label">{SORTS.find(([v]) => v === sort)?.[1] ?? "Sort"}</span>
        <select aria-label="Sort watchlists" value={sort} onChange={(e) => go({ sort: e.target.value as Sort })}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
    </div>
  );
}
