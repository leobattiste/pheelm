"use client";

import { useEffect } from "react";
import { toast } from "./Toast";

/** Shows the thank-you once, after Stripe sends the donor back, and tidies ?thanks out of the address. */
export default function DonateThanks() {
  useEffect(() => {
    toast("Thank you for your generosity and for believing in what we're building.", { kind: "success", duration: 8000 });
    window.history.replaceState(null, "", "/donate");
  }, []);
  return null;
}
