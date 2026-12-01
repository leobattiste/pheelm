"use client";

import { Children, useState, type ReactNode } from "react";

/** The filter chips under the carousel: each shows its own set of rows below, without a reload. */
export default function ExploreChips({ tabs, children }: { tabs: string[]; children: ReactNode }) {
  const [on, setOn] = useState(0);
  const panels = Children.toArray(children);
  return (
    <>
      <div className="xchips page" role="toolbar" aria-label="Show">
        {tabs.map((t, i) => (
          <button key={t} type="button" className="chip" aria-pressed={i === on} onClick={() => setOn(i)}>{t}</button>
        ))}
      </div>
      {panels.map((p, i) => <div key={i} className="xpanel" hidden={i !== on}>{p}</div>)}
    </>
  );
}
