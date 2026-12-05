"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

/** Starts a one-off Stripe Checkout for a donation and sends the donor there. Amounts are in dollars, $1–$10,000. */
export async function startDonation(form: FormData) {
  const key = process.env.STRIPE_SECRET_KEY;
  const custom = String(form.get("custom") ?? "").trim();
  const dollars = Math.round(Number(custom || form.get("amount")) * 100) / 100;
  if (!key || !Number.isFinite(dollars) || dollars < 1 || dollars > 10000) redirect("/donate?error=1");

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host") ?? "pheelm.com"}`;
  const body = new URLSearchParams({
    mode: "payment",
    submit_type: "donate",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(Math.round(dollars * 100)),
    "line_items[0][price_data][product_data][name]": "Donation to Pheelm",
    success_url: `${origin}/donate?thanks=1`,
    cancel_url: `${origin}/donate`,
  });
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const session = (await res.json().catch(() => null)) as { url?: string } | null;
  if (!res.ok || !session?.url) redirect("/donate?error=1");
  redirect(session.url);
}
