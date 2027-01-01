"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { cn } from "@/lib/utils";

/** A QR code drawn in the browser from one of our own addresses. */
export function Qr({ url, className }: { url: string; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  // svg is generated locally by the qrcode library from our own URL
  return <div className={cn("aspect-square [&_svg]:size-full", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}
