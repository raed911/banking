import { describe, expect, it, vi } from "vitest";
import { coordsFromMapsPage, coordsFromMapsUrl, resolveMapsUrl } from "./maps-link";

describe("google maps links", () => {
  it("reads the place pin from a full place URL", () => {
    expect(coordsFromMapsUrl("https://www.google.com/maps/place/Caf%C3%A9/@36.8421,10.1745,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d36.842155!4d10.176912")).toEqual({ lat: 36.842155, lng: 10.176912 });
  });
  it("reads the map center and query formats", () => {
    expect(coordsFromMapsUrl("https://www.google.com/maps/@36.80649,10.18153,18z")).toEqual({ lat: 36.80649, lng: 10.18153 });
    expect(coordsFromMapsUrl("https://maps.google.com/?q=36.8065,10.1815")).toEqual({ lat: 36.8065, lng: 10.1815 });
    expect(coordsFromMapsUrl("36.8065, 10.1815")).toEqual({ lat: 36.8065, lng: 10.1815 });
  });
  it("rejects text without coordinates", () => expect(coordsFromMapsUrl("https://maps.app.goo.gl/abc")).toBeNull());
  it("survives a malformed %-sequence and refuses the 0,0 placeholder", () => {
    expect(coordsFromMapsUrl("https://www.google.com/maps/@36.8,10.1,17z/%E0%A4%A")).toEqual({ lat: 36.8, lng: 10.1 });
    expect(coordsFromMapsUrl("0.0, 0.0")).toBeNull();
    expect(coordsFromMapsUrl("https://www.google.com/maps/@0.0,0.0,3z")).toBeNull();
  });
  it("reads the coordinates inside a Maps page", () => {
    expect(coordsFromMapsPage('<a href="https://www.google.com/maps/place/X/@36.81,10.17,17z/data=!3d36.8123!4d10.1789">')).toEqual({ lat: 36.8123, lng: 10.1789 });
    expect(coordsFromMapsPage('<meta content="https://maps.google.com/maps/api/staticmap?center=36.8065%2C10.1815&amp;zoom=15">')).toEqual({ lat: 36.8065, lng: 10.1815 });
    expect(coordsFromMapsPage("<html>nothing</html>")).toBeNull();
  });
});

describe("resolving a share link on the server", () => {
  const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
  const PLACE = "https://www.google.com/maps/place/Caf%C3%A9+X/@36.8421,10.1745,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d36.842155!4d10.176912";

  it("follows a short link to the place", async () => {
    const f = vi.fn(async () => redirect(PLACE));
    const r = await resolveMapsUrl("https://maps.app.goo.gl/AbC123", f as unknown as typeof fetch);
    expect(r?.coords).toEqual({ lat: 36.842155, lng: 10.176912 });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("https://maps.app.goo.gl/AbC123");
    expect(init.redirect).toBe("manual");
  });

  it("asks Google over https even for an http link", async () => {
    const f = vi.fn(async () => redirect(PLACE));
    await resolveMapsUrl("http://maps.app.goo.gl/AbC123", f as unknown as typeof fetch);
    expect(String((f.mock.calls[0] as unknown as [URL])[0])).toBe("https://maps.app.goo.gl/AbC123");
  });

  it("never fetches anything outside Google", async () => {
    const f = vi.fn();
    expect(await resolveMapsUrl("https://evil.example.com/maps?q=1", f as unknown as typeof fetch)).toBeNull();
    expect(await resolveMapsUrl("https://169.254.169.254/latest", f as unknown as typeof fetch)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("reads a consent page's address without fetching it", async () => {
    const consent = `https://consent.google.com/m?continue=${encodeURIComponent("https://www.google.com/maps/place/X/@36.8,10.1,17z")}`;
    const f = vi.fn(async () => redirect(consent));
    const r = await resolveMapsUrl("https://maps.app.goo.gl/AbC123", f as unknown as typeof fetch);
    expect(r?.coords).toEqual({ lat: 36.8, lng: 10.1 });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("stops at a redirect outside Google", async () => {
    const f = vi.fn(async () => redirect("https://evil.example.com/next"));
    const r = await resolveMapsUrl("https://maps.app.goo.gl/AbC123", f as unknown as typeof fetch);
    expect(r).toEqual({ coords: null, url: "https://maps.app.goo.gl/AbC123" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("reads the page when the address has no coordinates", async () => {
    const f = vi.fn(async () => new Response('<meta content="https://maps.google.com/maps/api/staticmap?center=36.8065%2C10.1815&amp;zoom=15">', { status: 200 }));
    expect((await resolveMapsUrl("https://maps.app.goo.gl/AbC123", f as unknown as typeof fetch))?.coords).toEqual({ lat: 36.8065, lng: 10.1815 });
  });

  it("gives up after a few hops, and within its time budget", async () => {
    const loop = vi.fn(async () => redirect("https://maps.app.goo.gl/again"));
    expect((await resolveMapsUrl("https://maps.app.goo.gl/AbC123", loop as unknown as typeof fetch))?.coords).toBeNull();
    expect(loop).toHaveBeenCalledTimes(5);
    const hang = vi.fn((_u: URL, init?: RequestInit) => new Promise<Response>((_ok, ko) => init?.signal?.addEventListener("abort", () => ko(new Error("aborted")))));
    const started = Date.now();
    expect(await resolveMapsUrl("https://maps.app.goo.gl/AbC123", hang as unknown as typeof fetch, 700)).toEqual({ coords: null, url: "https://maps.app.goo.gl/AbC123" });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("takes plain coordinates as they are", async () => {
    const f = vi.fn();
    expect(await resolveMapsUrl("36.8065, 10.1815", f as unknown as typeof fetch)).toEqual({ coords: { lat: 36.8065, lng: 10.1815 }, url: null });
    expect(f).not.toHaveBeenCalled();
  });
});
