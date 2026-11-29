"use client";
import { useId, useState } from "react";

/**
 * One image for the submission: upload a file (checked and resized by /api/submit/photo) or paste
 * a link. The value is always an address; the parent keeps it and sends it with the form.
 */
export default function ImageField({ label, hint, kind, value, onChange }: {
  label: string; hint?: string; kind: "poster" | "photo" | "still"; value: string; onChange: (url: string) => void;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const body = new FormData();
      body.set("file", file); body.set("kind", kind);
      const res = await fetch("/api/submit/photo", { method: "POST", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) throw new Error(data.error || "The image couldn't be uploaded.");
      onChange(data.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The image couldn't be uploaded.");
    } finally { setBusy(false); }
  }

  return (
    <div className="field image-field">
      <label htmlFor={id}>{label}{hint ? <> <span className="hint">{hint}</span></> : null}</label>
      <div className="image-field-row">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- a member's own preview, not a catalog image.
          <img className={`image-field-preview ${kind}`} src={value} alt="" />
        ) : null}
        <div className="image-field-inputs">
          <input id={id} type="url" placeholder="Paste a link, or upload" maxLength={500} value={value} onChange={(e) => onChange(e.target.value)} />
          <label className="button ghost small">
            {busy ? "Uploading…" : "Upload"}
            <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {value ? <button type="button" className="button quiet small" onClick={() => onChange("")}>Remove</button> : null}
        </div>
      </div>
      {error ? <p className="notice error" role="alert">{error}</p> : null}
    </div>
  );
}
