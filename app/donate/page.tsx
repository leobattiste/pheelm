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
              Pheelm is completely independent. We receive no outside funding, display no ads, and never sell your data.
            </p>
            <p className="lead">
              Your contributions help us cover operating costs, maintain and improve the platform, expand our collection
              of films and directors, and keep Pheelm free and accessible to everyone.
            </p>
          </header>
          <div className="muted info-note donate-notes">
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
          <p className="muted donate-secure">Payments are handled securely by Stripe. We don&rsquo;t manage or see your card details.</p>
        </div>
      </div>
    </article>
  );
}
