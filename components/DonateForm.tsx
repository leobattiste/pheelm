"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { startDonation } from "@/app/donate/actions";

const AMOUNTS = [5, 10, 20];

function Give({ amount }: { amount: string }) {
  const { pending } = useFormStatus();
  const n = Number(amount);
  return (
    <button type="submit" className="button donate-submit" disabled={pending || !(n >= 1)}>
      {pending ? "Opening checkout…" : n >= 1 ? `Donate $${n % 1 ? n.toFixed(2) : n}` : "Donate"}
    </button>
  );
}

/** Pick $5, $10 or $20, or type an amount; Stripe's checkout opens to pay. */
export default function DonateForm() {
  const [picked, setPicked] = useState("10");
  const [custom, setCustom] = useState("");
  const amount = custom || picked;
  return (
    <form action={startDonation} className="donate-form">
      <div className="donate-amounts" role="radiogroup" aria-label="Amount">
        {AMOUNTS.map((a) => (
          <label key={a} className="chip donate-amount" data-on={!custom && picked === String(a)}>
            <input type="radio" name="amount" value={a} checked={!custom && picked === String(a)} onChange={() => { setPicked(String(a)); setCustom(""); }} />
            ${a}
          </label>
        ))}
      </div>
      <label className="field">
        Other amount
        <span className="donate-custom">
          <span aria-hidden="true">$</span>
          <input name="custom" type="number" inputMode="decimal" min={1} max={10000} step="0.01" placeholder="Enter amount" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </span>
      </label>
      <Give amount={amount} />
    </form>
  );
}
