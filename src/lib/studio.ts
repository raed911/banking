/** Studio: VAYRO's own social-media workspace (private bucket, platform admin only). */
export const STUDIO_BUCKET = "studio";
/** Same as the bucket's file_size_limit (and the project-wide storage limit): phone videos often pass 50 MB. */
export const STUDIO_MAX_BYTES = 500 * 1024 * 1024;

const TYPES: Record<string, string> = {
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp", mkv: "video/x-matroska",
  m4a: "audio/mp4", mp3: "audio/mpeg", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", oga: "audio/ogg", amr: "audio/amr", caf: "audio/x-caf",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic",
};

/** The file's own name, without any folder a browser or a crafted name may carry. */
const baseName = (name: string) => name.split(/[\\/]/).pop() ?? "";

function ext(name: string) {
  const b = baseName(name), dot = b.lastIndexOf(".");
  return dot > 0 ? b.slice(dot + 1).toLowerCase() : "";
}

/** The upload's content type: the browser's when it is a video/audio/image type, else guessed from the extension (phones often send none). */
export function studioContentType(name: string, browserType: string): string | null {
  if (/^(video|audio|image)\/[\w.+-]+$/.test(browserType)) return browserType;
  return TYPES[ext(name)] ?? null;
}

export type StudioKind = "video" | "audio" | "image" | "other";
export function studioKind(name: string): StudioKind {
  const t = TYPES[ext(name)];
  return t ? (t.split("/")[0] as StudioKind) : "other";
}

/** Where an uploaded file goes: in/<utc stamp>-<random>-<ascii name>.<ext> (storage keys stay ASCII; the stamp keeps them in order). */
export function studioUploadPath(name: string, now: Date, random: string) {
  const b = baseName(name), e = ext(b).replace(/[^a-z0-9]/g, "").slice(0, 5);
  const dot = b.lastIndexOf(".");
  const base = (dot > 0 ? b.slice(0, dot) : b).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "fichier";
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  return `in/${stamp}-${random.replace(/[^\w]/g, "").slice(0, 8)}-${base}${e ? `.${e}` : ""}`;
}

/** A studio object the admin page may sign or delete: one level under in/ or out/, plain ASCII name. */
export function isStudioPath(path: string) {
  return /^(in|out)\/[\w][\w.-]*$/.test(path) && !path.includes("..");
}
