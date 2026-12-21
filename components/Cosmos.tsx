"use client";

import { useEffect, useRef } from "react";

// Animated space backdrop: drifting aurora clouds and a twinkling starfield.
export default function Cosmos() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, devicePixelRatio || 1);
    let stars: { x: number; y: number; r: number; p: number; s: number }[] = [];
    let raf = 0;
    let px = 0, py = 0;

    const size = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
      stars = Array.from({ length: 140 }, () => ({
        x: Math.random() * c.width,
        y: Math.random() * c.height,
        r: (Math.random() * 1.3 + 0.3) * dpr,
        p: Math.random() * Math.PI * 2,
        s: 0.4 + Math.random() * 1.2,
      }));
    };
    const draw = (t: number) => {
      ctx.clearRect(0, 0, c.width, c.height);
      for (const st of stars) {
        const a = still ? 0.7 : 0.35 + 0.65 * Math.abs(Math.sin(st.p + t * 0.001 * st.s));
        ctx.globalAlpha = a;
        ctx.fillStyle = st.r > 1.4 * dpr ? "#d9d2ff" : "#ffffff";
        ctx.beginPath();
        ctx.arc(st.x + px * st.r * 4, st.y + py * st.r * 4, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      px = e.clientX / innerWidth - 0.5;
      py = e.clientY / innerHeight - 0.5;
    };
    size();
    raf = requestAnimationFrame(draw);
    addEventListener("resize", size);
    addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
      removeEventListener("pointermove", move);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-navy">
      <div className="absolute -top-32 -left-24 size-[420px] animate-drift rounded-full bg-blue/40 blur-[90px]" />
      <div className="absolute top-1/3 -right-32 size-[380px] animate-drift rounded-full bg-teal/25 blur-[100px] [animation-delay:-6s]" />
      <div className="absolute -bottom-40 left-1/4 size-[460px] animate-drift rounded-full bg-[#ff4fd8]/20 blur-[110px] [animation-delay:-12s]" />
      <canvas ref={ref} className="absolute inset-0 size-full" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,#06021a_100%)]" />
    </div>
  );
}
