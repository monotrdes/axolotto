"use client";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { CampaignAuthProvider } from "@/components/campaign/CampaignAuthProvider";

const LegacyProviders = dynamic(() => import("./PrivyProviderWrapper"), { ssr: false });

export default function AppProviders({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (path === "/" || path === "/terms" || path === "/privacy") return <>{children}</>;
  if (path === "/play" || path.startsWith("/play/campaign")) {
    return <CampaignAuthProvider>{children}</CampaignAuthProvider>;
  }
  return <LegacyProviders>{children}</LegacyProviders>;
}
