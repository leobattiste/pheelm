"use client";

import { useState } from "react";

/** Muted looping trailer that fills the hero card; the still underneath shows until it's ready. */
export default function HeroTrailer({ embed, title }: { embed: string; title: string }) {
  const [ready, setReady] = useState(false);
  const yt = embed.includes("youtube");
  const id = embed.split("/").pop() ?? "";
  const src = yt
    ? `${embed}?autoplay=1&mute=1&controls=0&loop=1&playlist=${id}&playsinline=1&modestbranding=1&rel=0&disablekb=1&iv_load_policy=3`
    : `${embed}?autoplay=1&muted=1&loop=1&background=1`;
  return (
    <iframe
      className={`fhero-video${ready ? " is-ready" : ""}`}
      src={src}
      title={`${title} trailer preview`}
      allow="autoplay; encrypted-media"
      tabIndex={-1}
      aria-hidden="true"
      loading="lazy"
      onLoad={() => setTimeout(() => setReady(true), 1200)}
    />
  );
}
