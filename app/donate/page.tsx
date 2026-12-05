import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import DonateForm from "@/components/DonateForm";

export const metadata: Metadata = publicPageMetadata("/donate");

/** Donate: pick an amount and pay in Stripe Checkout; a thank-you when Stripe sends donors back with ?thanks. */
export default async function DonatePage({ searchParams }: { searchParams: Promise<{ thanks?: string; error?: string }> }) {
  const { thanks, error } = await searchParams;
  return (
    <article className="page full-width info-page donate-page">
      <div className="form-split">
        <div className="form-split-intro">
          <header className="page-head">
            <h1>Donate</h1>
            <p className="lead">
              Pheelm is an independent platform dedicated to helping people discover films by Black directors
              around the world. We believe their stories and contributions to cinema deserve greater recognition.
            </p>
            <p className="lead">
              We don&rsquo;t run ads, and your donations help us cover operating costs, improve the platform, and
              keep Pheelm accessible to everyone. Every contribution, no matter the amount, helps us continue
              building and growing.
            </p>
          </header>
          <div className="muted info-note donate-notes">
            <p>Payments are handled securely by Stripe. Pheelm never sees your card details.</p>
            <p>Pheelm is not a tax-exempt charity, so donations are not tax-deductible.</p>
            <p>For a problem with a payment, <Link href="/contact">contact us</Link>.</p>
          </div>
        </div>
        <div className="form-split-form">
          {thanks !== undefined && (
            <p className="donate-thanks" role="status">Thank you for your donation. It means a lot.</p>
          )}
          {error !== undefined && (
            <p className="form-error" role="alert">Checkout couldn&rsquo;t open. Please try again.</p>
          )}
          <DonateForm />
        </div>
      </div>
    </article>
  );
}
