/**
 * Re-export del tipo WorldCardsCtx para que hotspotRouter.ts (módulo puro, sin "use client")
 * pueda importarlo sin crear dependencia circular con WorldCards.tsx.
 */
export type { WorldCardsCtx } from "@/components/world/WorldCards";
