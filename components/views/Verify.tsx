"use client";

import { CheckCircle2, Circle, Clock } from "lucide-react";
import { useStore } from "@/lib/store";
import { Btn, DemoNote, Header, Panel } from "../ui";

const steps = ["Email and phone number", "Country of residence", "Passport or national ID", "Selfie check", "Proof of address"];

export default function Verify() {
  const s = useStore();
  const done = s.kyc === "verified";
  return (
    <>
      <Header title="Verify identity" back="home" />
      <div className="space-y-4 px-5">
        <p className="text-mist">By law we must confirm who you are before you can use the card. It takes about 3 minutes.</p>
        <Panel className="space-y-4">
          {steps.map((t, i) => {
            const ok = done || i < 2;
            const Icon = ok ? CheckCircle2 : i === 2 && s.kyc === "pending" ? Clock : Circle;
            return (
              <div key={t} className="flex items-center gap-3">
                <Icon className={ok ? "size-6 text-teal" : "size-6 text-mist"} />
                <span className={ok ? "" : "text-mist"}>{t}</span>
              </div>
            );
          })}
        </Panel>
        {done ? (
          <p className="text-center font-display text-base font-bold text-teal">You are verified ✓</p>
        ) : (
          <Btn onClick={() => s.set({ kyc: "verified" })}>Continue verification</Btn>
        )}
        <p className="text-[13px] text-mist">Bank App is not available to residents of Tunisia.</p>
        <DemoNote>Demo – the real check is done by an identity-verification partner.</DemoNote>
      </div>
    </>
  );
}
