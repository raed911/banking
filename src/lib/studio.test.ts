import { describe, expect, it } from "vitest";
import { isStudioPath, studioContentType, studioKind, studioUploadPath } from "./studio";

const now = new Date("2026-12-12T22:41:05.123Z");

describe("studio files", () => {
  it("keeps storage keys ASCII, ordered and unique", () => {
    expect(studioUploadPath("Reel concurrent.MP4", now, "a1b2c3d4-xxxx")).toBe("in/20261212T224105Z-a1b2c3d4-Reel-concurrent.mp4");
    expect(studioUploadPath("صوت ١.m4a", now, "ffffffff")).toBe("in/20261212T224105Z-ffffffff-fichier.m4a");
    expect(studioUploadPath("../../etc/passwd", now, "12345678")).toBe("in/20261212T224105Z-12345678-passwd");
    expect(studioUploadPath("Capture d’écran.mov", now, "abcdefgh")).toBe("in/20261212T224105Z-abcdefgh-Capture-d-ecran.mov");
  });
  it("every generated key is one the page may sign", () => {
    for (const n of ["a.mp4", "صوت.m4a", "../x", "...", "x y z.webm"]) expect(isStudioPath(studioUploadPath(n, now, "abcd1234"))).toBe(true);
  });
  it("refuses keys outside in/ and out/", () => {
    expect(isStudioPath("out/final-1.mp4")).toBe(true);
    expect(isStudioPath("in/../brand/x.png")).toBe(false);
    expect(isStudioPath("in/a/b.mp4")).toBe(false);
    expect(isStudioPath("secret/x.mp4")).toBe(false);
    expect(isStudioPath("in/.hidden")).toBe(false);
    expect(isStudioPath("in/")).toBe(false);
  });
  it("guesses the content type when the phone sends none", () => {
    expect(studioContentType("voix.m4a", "")).toBe("audio/mp4");
    expect(studioContentType("note.opus", "application/octet-stream")).toBe("audio/ogg");
    expect(studioContentType("reel.mov", "video/quicktime")).toBe("video/quicktime");
    expect(studioContentType("doc.pdf", "application/pdf")).toBeNull();
    expect(studioContentType("noext", "")).toBeNull();
  });
  it("sorts files into video, audio and image", () => {
    expect(studioKind("in/x-reel.mp4")).toBe("video");
    expect(studioKind("in/x-voix.M4A")).toBe("audio");
    expect(studioKind("in/x.jpg")).toBe("image");
    expect(studioKind("in/x.zip")).toBe("other");
  });
});
