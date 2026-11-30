import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Supabase and Vercel's Supabase integration name these keys in a few different ways.
// Whichever is set, pass it to the browser under the names the site reads.
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "";

if (process.env.VERCEL && (!supabaseUrl || !supabaseKey)) {
  // Shows in the Vercel build log, so a missing key is easy to spot.
  console.warn(
    "\n⚠ Supabase keys not found: accounts, watchlists and the admin stay off.\n" +
      "  Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY for the Production environment in Vercel, then redeploy.\n",
  );
}

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // Posters come from many places (TMDB, Supabase storage, links pasted in the admin).
  images: { unoptimized: true },
  // The share images read Inter and Beth Ellen from assets/fonts at run time, so ship those files with them.
  outputFileTracingIncludes: {
    "/api/og": ["./assets/fonts/**"],
    "/[member]/opengraph-image": ["./assets/fonts/**"],
    "/directors/[slug]/opengraph-image": ["./assets/fonts/**"],
    "/people/[slug]/opengraph-image": ["./assets/fonts/**"],
    "/opengraph-image": ["./assets/fonts/**"],
    "/films/[slug]/opengraph-image": ["./assets/fonts/**"],
    "/c/[id]/opengraph-image": ["./assets/fonts/**"],
    "/watchlists/[slug]/opengraph-image": ["./assets/fonts/**"],
    "/icon": ["./assets/fonts/**"],
    "/apple-icon": ["./assets/fonts/**"],
  },
  staticPageGenerationTimeout: 180,
  poweredByHeader: false,
  // The Journal was removed; old links go to the home page.
  async redirects() {
    return [
      { source: "/collections", destination: "/watchlists", permanent: true },
      // Search now lives on the Films and Directors pages, where the words carry over.
      { source: "/search", destination: "/films", permanent: false },
      // Explore was removed; Films is where browsing starts.
      { source: "/explore", destination: "/films", permanent: true },
      { source: "/journal", destination: "/", permanent: true },
      { source: "/journal/:slug*", destination: "/", permanent: true },
    ];
  },
  async headers() {
    return [
      // The service worker is always checked for updates, so a new version reaches installed apps.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
      {
        source: "/:path*",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Nobody else can put the site in a frame (stops clickjacking on sign-in and the admin).
          // Scripts only from Pheelm itself and Cloudflare's bot check, so an injected <script src>
          // from anywhere else won't run. (Next's own inline scripts need 'unsafe-inline'.) Forms post only to
          // Pheelm and PayPal (the PayPal Donate button's Checkout submits a form to paypal.com).
          { key: "Content-Security-Policy", value: `frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://www.paypal.com https://*.paypal.com; object-src 'none'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://challenges.cloudflare.com https://va.vercel-scripts.com https://www.paypal.com https://*.paypal.com https://*.paypalobjects.com` },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
        ],
      },
    ];
  },
  env: {
    NEXT_PUBLIC_SUPABASE_URL: supabaseUrl.trim(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: supabaseKey.trim(),
  },
};

// Error reporting. Readable stack traces need SENTRY_AUTH_TOKEN (Vercel, Production); without it the build still works.
export default withSentryConfig(nextConfig, {
  org: "pheelm",
  project: "pheelm",
  authToken: process.env.SENTRY_AUTH_TOKEN,
  // With SENTRY_AUTH_TOKEN set: each Vercel build is a release tied to its commits and marked as deployed.
  release: {
    name: process.env.VERCEL_GIT_COMMIT_SHA,
    setCommits: { auto: true, ignoreMissing: true, ignoreEmpty: true },
    deploy: process.env.VERCEL_ENV ? { env: process.env.VERCEL_ENV } : undefined,
  },
  silent: !process.env.CI,
  telemetry: false,
});
