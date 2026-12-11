import assert from 'node:assert/strict';
import fs from 'node:fs';

const page = fs.readFileSync('app/donate/page.tsx', 'utf8');
const form = fs.readFileSync('components/DonateForm.tsx', 'utf8');
const action = fs.readFileSync('app/donate/actions.ts', 'utf8');
const thanks = fs.readFileSync('components/DonateThanks.tsx', 'utf8');
const header = fs.readFileSync('components/SiteHeader.tsx', 'utf8');
const config = fs.readFileSync('next.config.ts', 'utf8');

// The Donate page: pick $5, $10 or $20 (or type an amount), then pay in Stripe Checkout.
assert.match(page, /<DonateForm \/>/);
assert.match(form, /const AMOUNTS = \[5, 10, 20\]/);
assert.match(form, /action=\{startDonation\}/);
assert.match(form, /name="custom"[^>]*min=\{1\}[^>]*max=\{10000\}/);

// The server action keeps the amount in range, uses only the server-side secret, and returns donors to /donate.
assert.match(action, /^"use server";/);
assert.match(action, /process\.env\.STRIPE_SECRET_KEY/);
assert.doesNotMatch(action, /NEXT_PUBLIC_STRIPE_SECRET/, 'the secret key must never be public');
assert.match(action, /dollars < 1 \|\| dollars > 10000\) redirect\("\/donate\?error=1"\)/);
assert.match(action, /https:\/\/api\.stripe\.com\/v1\/checkout\/sessions/);
assert.match(action, /success_url: `\$\{origin\}\/donate\?thanks=1`/);
assert.match(action, /cancel_url: `\$\{origin\}\/donate`/);

// A thank-you when Stripe sends donors back, and an error line when checkout can't open.
assert.match(page, /thanks !== undefined && <DonateThanks \/>/);
assert.match(page, /error !== undefined/);
assert.match(thanks, /replaceState\(null, "", "\/donate"\)/);

// The security policy lets the browser follow the redirect to Stripe's checkout.
assert.match(config, /form-action 'self' https:\/\/checkout\.stripe\.com/);

// The menu opens the Donate page.
assert.match(header, /<Link href="\/donate"[^>]*>.*Donate<\/Link>/);
console.log('PASS: The Donate page takes an amount and opens Stripe Checkout, with a thank-you on return.');
