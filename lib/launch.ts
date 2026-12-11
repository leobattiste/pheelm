import { supabaseEnabled } from "@/lib/supabase/config";

/**
 * Early access switch. While it's on, signed-out visitors see only the pages proxy.ts lists as
 * open (the home page and the pages about Pheelm), the header hides the menu from them, and the
 * sign-up wording says "early access".
 *
 * To launch: set NEXT_PUBLIC_EARLY_ACCESS=off in Vercel (Production) and redeploy.
 * Anything else, or nothing, keeps early access on.
 */
export const EARLY_ACCESS = process.env.NEXT_PUBLIC_EARLY_ACCESS?.trim().toLowerCase() !== "off";

/** Early access is enforced only where sign-in works (not in local runs without Supabase keys). */
export const MEMBERS_ONLY_SITE = EARLY_ACCESS && supabaseEnabled;
