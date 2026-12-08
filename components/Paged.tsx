"use client";

import { Children, useState, type ReactNode } from "react";
import { PaginationControls } from "./BackToTop";
import { PAGE_SIZE } from "@/lib/site";

/**
 * A list that shows a screenful at a time (PAGE_SIZE) with a "Load more" button. The items are drawn
 * on the server, so the first screenful is in the saved page; the rest are only revealed here.
 */
export default function Paged({ className, children, size = PAGE_SIZE }: { className: string; children: ReactNode; size?: number }) {
  const items = Children.toArray(children);
  const [shown, setShown] = useState(size);
  return (
    <>
      <ul className={className}>{items.slice(0, shown)}</ul>
      {shown < items.length && (
        <PaginationControls onLoadMore={() => setShown((n) => n + size)} />
      )}
    </>
  );
}
