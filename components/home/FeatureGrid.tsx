export type HomeFeature = {
  id: string; title: string; intro: string; alt: string; shot: string;
};

/**
 * The features section on the home page: the four parts of Pheelm as a grid of cards. Each card shows a
 * screenshot of the real page (in the visitor's theme) and a single description of what that part is for. Two cards across on wide screens, one on phones. Nothing to click, so it needs no
 * script. Screenshots live in public/home (scripts/capture-home-screenshots.mjs).
 */
export default function FeatureGrid({ features }: { features: HomeFeature[] }) {
  return (
    <section className="hf" aria-labelledby="hf-title">
      <div className="hf-head">
        <h2 id="hf-title">A space to support Black filmmakers around the world.</h2>
      </div>
      <ul className="hf-grid">
        {features.map((f) => (
          <li key={f.id} className="hf-card">
            <div className="hf-card-head">
              <h3>{f.title}</h3>
              <p className="hf-panel-intro">{f.intro}</p>
            </div>
            <figure className="hf-stage">
              {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size screenshot, not a poster. */}
              <img className="shot-dark" src={`/home/${f.shot}-dark.webp`} alt={f.alt} width={1600} height={1600} loading="lazy" decoding="async" />
              {/* eslint-disable-next-line @next/next/no-img-element -- a fixed-size screenshot, not a poster. */}
              <img className="shot-light" src={`/home/${f.shot}-light.webp`} alt={f.alt} width={1600} height={1600} loading="lazy" decoding="async" />
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
