"use client";
import { createContext, useContext } from "react";

export type ClientBrand = { partner: boolean; name: string; logoUrl: string | null; primary: string; accent: string };
const BrandContext = createContext<ClientBrand>({ partner: false, name: "VAYRO", logoUrl: null, primary: "#101828", accent: "#C6F36B" });

export function BrandProvider({ value, children }: { value: ClientBrand; children: React.ReactNode }) {
  return <BrandContext.Provider value={value}>{children}</BrandContext.Provider>;
}
export const useBrand = () => useContext(BrandContext);
