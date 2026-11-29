import { NextResponse } from "next/server";
import sharp from "sharp";
import { getServerClient, getViewer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BUCKET = "submission-images";
const MAX_BYTES = 4 * 1024 * 1024; // the request limit on Vercel is 4.5 MB
const MAX_PER_MEMBER = 200; // a member's stored images, across all their submissions
// The longest side each kind of image keeps. Posters and portraits stay tall; stills stay wide.
const LARGEST: Record<string, number> = { poster: 1800, photo: 1200, still: 1920 };

/**
 * One image for the "Submit your film" form: checked, turned upright, resized, stripped of its
 * metadata (including GPS) and kept as WebP in the member's own folder. Returns its public address,
 * which the form then sends with the rest of the submission.
 */
export async function POST(request: Request) {
  const db = await getServerClient();
  if (!db) return NextResponse.json({ error: "Uploads aren't available yet." }, { status: 503 });
  const user = await getViewer(db);
  if (!user) return NextResponse.json({ error: "Sign in to add images." }, { status: 401 });

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "That upload couldn't be read. Try again." }, { status: 400 }); }
  const file = form.get("file");
  const kind = String(form.get("kind") ?? "still");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Choose an image." }, { status: 400 });
  if (!(kind in LARGEST)) return NextResponse.json({ error: "Unknown image type." }, { status: 400 });
  if (file.size > MAX_BYTES || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return NextResponse.json({ error: "Choose a JPG, PNG or WebP image up to 4 MB." }, { status: 400 });
  }

  const { data: existing, error: listError } = await db.storage.from(BUCKET).list(user.id, { limit: MAX_PER_MEMBER });
  if (listError) return NextResponse.json({ error: "Uploads aren't available right now. Try again in a moment." }, { status: 503 });
  if ((existing?.length ?? 0) >= MAX_PER_MEMBER) return NextResponse.json({ error: "You've reached the limit for images. Link to the rest instead." }, { status: 429 });

  let bytes: Buffer;
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 40_000_000, animated: false });
    const meta = await image.metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) throw new Error("format");
    bytes = await image.rotate().resize(LARGEST[kind], LARGEST[kind], { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch {
    return NextResponse.json({ error: "That image couldn't be opened. Choose another JPG, PNG or WebP." }, { status: 400 });
  }

  const path = `${user.id}/${crypto.randomUUID()}.webp`;
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
  if (error) return NextResponse.json({ error: "The image couldn't be saved. Try again in a moment." }, { status: 500 });
  return NextResponse.json({ url: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl });
}
