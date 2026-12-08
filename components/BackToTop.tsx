"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";

export function BackToTopButton() {
  const top = () => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "instant" });
    // The control disappears at the top; leave keyboard focus at the page content.
    document.querySelector<HTMLElement>("#main")?.focus({ preventScroll: true });
  };

  return (
    <button type="button" className="back-to-top" onClick={top} aria-label="Back to top" title="Back to top">
      <Icon name="arrowUp" />
    </button>
  );
}

/** One aligned footer row, shared by every paginated page. */
export function PaginationControls({ onLoadMore }: { onLoadMore: () => void }) {
  return (
    <div className="pagination-controls page-pagination">
      <button type="button" className="button ghost more" onClick={onLoadMore}>Load more</button>
      <BackToTopButton />
    </div>
  );
}

/** The floating control hands off to the same right-hand control in the list footer. */
export default function BackToTop() {
  const path = usePathname();
  const movie = path.startsWith("/films/");
  const [shownOn, setShownOn] = useState<string | null>(null);

  useEffect(() => {
    if (movie) return;
    const update = () => {
      const footerVisible = Array.from(document.querySelectorAll(".page-pagination > .back-to-top")).some(button => {
        const rect = button.getBoundingClientRect();
        return rect.width > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight;
      });
      setShownOn(window.scrollY > 160 && !footerVisible ? path : null);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    const main = document.querySelector("#main");
    if (main) observer.observe(main);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, [path, movie]);

  if (movie || shownOn !== path) return null;
  return <div className="floating-controls"><BackToTopButton /></div>;
}
