"use client";

import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { API_BASE } from "@/lib/api";
import { useAccountCapabilities } from "@/context/AccountCapabilitiesContext";
import type { AccountCapabilities } from "@/lib/accountCapabilities";

export type ProductMode = string;
export type EconomyAuthority = "chain" | "database";
export type EconomyAuthorityStatus = "target_not_enforced" | "database_legacy";

export interface GameplayCapabilities {
  free_play: boolean;
  fixed_spending: boolean;
  paid_entries: boolean;
  token_rewards: boolean;
  passive_token_rewards: boolean;
  jackpot: boolean;
}

export interface CommerceCapabilities {
  fixed_item_shop: boolean;
  fiat_payments: boolean;
  crypto_checkout: boolean;
  player_marketplace: boolean;
  creator_payouts: boolean;
  vip_sales: boolean;
  purchased_random_rewards: boolean;
}

export interface TokenCapabilities {
  player_transfers: boolean;
  cashout: boolean;
}

export interface AssetCapabilities {
  card_crafting: boolean;
  board_mutations: boolean;
  hatching: boolean;
  legacy_asset_claims: boolean;
  reciclon: boolean;
}

export interface SafetyCapabilities {
  adult_required_for_commerce: boolean;
  client_reported_rewards: boolean;
  promotional_token_rewards: boolean;
}

export interface ProductPolicy {
  product_mode: ProductMode;
  economy_authority: EconomyAuthority;
  economy_authority_status: EconomyAuthorityStatus;
  gameplay: GameplayCapabilities;
  commerce: CommerceCapabilities;
  tokens: TokenCapabilities;
  assets: AssetCapabilities;
  safety: SafetyCapabilities;
}

export interface UseProductPolicyResult {
  globalPolicy: ProductPolicy;
  capabilities: ProductPolicy;
  accountHydrated: boolean;
  loading: boolean;
  error: string | null;
}

/**
 * The client starts and fails closed. A capability is enabled only when the
 * policy endpoint explicitly returns the boolean value `true`.
 */
export const SAFE_PRODUCT_POLICY: ProductPolicy = {
  product_mode: "non_gambling",
  economy_authority: "chain",
  economy_authority_status: "target_not_enforced",
  gameplay: {
    free_play: false,
    fixed_spending: false,
    paid_entries: false,
    token_rewards: false,
    passive_token_rewards: false,
    jackpot: false,
  },
  commerce: {
    fixed_item_shop: false,
    fiat_payments: false,
    crypto_checkout: false,
    player_marketplace: false,
    creator_payouts: false,
    vip_sales: false,
    purchased_random_rewards: false,
  },
  tokens: {
    player_transfers: false,
    cashout: false,
  },
  assets: {
    card_crafting: false,
    board_mutations: false,
    hatching: false,
    legacy_asset_claims: false,
    reciclon: false,
  },
  safety: {
    adult_required_for_commerce: true,
    client_reported_rewards: false,
    promotional_token_rewards: false,
  },
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;
}

function enabled(record: UnknownRecord | null, key: string): boolean {
  return record?.[key] === true;
}

function requiredUnlessExplicitlyDisabled(record: UnknownRecord | null, key: string): boolean {
  return record?.[key] !== false;
}

function normalizePolicy(value: unknown): ProductPolicy {
  const root = asRecord(value);
  const gameplay = asRecord(root?.gameplay);
  const commerce = asRecord(root?.commerce);
  const tokens = asRecord(root?.tokens);
  const assets = asRecord(root?.assets);
  const safety = asRecord(root?.safety);

  const productMode = root?.product_mode;
  const economyAuthority = root?.economy_authority;
  const economyAuthorityStatus = root?.economy_authority_status;

  return {
    product_mode:
      typeof productMode === "string" ? productMode : SAFE_PRODUCT_POLICY.product_mode,
    economy_authority:
      economyAuthority === "chain" || economyAuthority === "database"
        ? economyAuthority
        : SAFE_PRODUCT_POLICY.economy_authority,
    economy_authority_status:
      economyAuthorityStatus === "target_not_enforced" || economyAuthorityStatus === "database_legacy"
        ? economyAuthorityStatus
        : SAFE_PRODUCT_POLICY.economy_authority_status,
    gameplay: {
      free_play: enabled(gameplay, "free_play"),
      fixed_spending: enabled(gameplay, "fixed_spending"),
      paid_entries: enabled(gameplay, "paid_entries"),
      token_rewards: enabled(gameplay, "token_rewards"),
      passive_token_rewards: enabled(gameplay, "passive_token_rewards"),
      jackpot: enabled(gameplay, "jackpot"),
    },
    commerce: {
      fixed_item_shop: enabled(commerce, "fixed_item_shop"),
      fiat_payments: enabled(commerce, "fiat_payments"),
      crypto_checkout: enabled(commerce, "crypto_checkout"),
      player_marketplace: enabled(commerce, "player_marketplace"),
      creator_payouts: enabled(commerce, "creator_payouts"),
      vip_sales: enabled(commerce, "vip_sales"),
      purchased_random_rewards: enabled(commerce, "purchased_random_rewards"),
    },
    tokens: {
      player_transfers: enabled(tokens, "player_transfers"),
      cashout: enabled(tokens, "cashout"),
    },
    assets: {
      card_crafting: enabled(assets, "card_crafting"),
      board_mutations: enabled(assets, "board_mutations"),
      hatching: enabled(assets, "hatching"),
      legacy_asset_claims: enabled(assets, "legacy_asset_claims"),
      reciclon: enabled(assets, "reciclon"),
    },
    safety: {
      adult_required_for_commerce: requiredUnlessExplicitlyDisabled(safety, "adult_required_for_commerce"),
      client_reported_rewards: enabled(safety, "client_reported_rewards"),
      promotional_token_rewards: enabled(safety, "promotional_token_rewards"),
    },
  };
}

/** Combine global flags with server-derived per-account grants. */
export function applyAccountCapabilities(
  policy: ProductPolicy,
  account: AccountCapabilities,
): ProductPolicy {
  return {
    ...policy,
    gameplay: {
      ...policy.gameplay,
      free_play: policy.gameplay.free_play && account.can_play,
      fixed_spending: policy.gameplay.fixed_spending && account.can_play,
      // Paid entries are prohibited globally in the public mode. The account
      // contract currently exposes play eligibility, not a distinct entry-fee
      // grant, so do not infer one from purchase eligibility.
      paid_entries: policy.gameplay.paid_entries && account.can_play,
      token_rewards: policy.gameplay.token_rewards && account.can_play,
      passive_token_rewards:
        policy.gameplay.passive_token_rewards && account.can_play,
    },
    commerce: {
      ...policy.commerce,
      fixed_item_shop: policy.commerce.fixed_item_shop && account.can_play,
      fiat_payments: policy.commerce.fiat_payments && account.can_purchase,
      crypto_checkout:
        policy.commerce.crypto_checkout
        && account.can_purchase
        && account.can_use_embedded_wallet,
      player_marketplace:
        policy.commerce.player_marketplace && account.can_use_marketplace,
      creator_payouts:
        policy.commerce.creator_payouts && account.can_receive_payouts,
      vip_sales: policy.commerce.vip_sales && account.can_purchase,
      purchased_random_rewards:
        policy.commerce.purchased_random_rewards && account.can_play,
    },
    tokens: {
      player_transfers:
        policy.tokens.player_transfers && account.can_use_marketplace,
      cashout: policy.tokens.cashout && account.can_receive_payouts,
    },
    assets: {
      card_crafting: policy.assets.card_crafting && account.can_play,
      board_mutations: policy.assets.board_mutations && account.can_play,
      hatching: policy.assets.hatching && account.can_play,
      legacy_asset_claims: policy.assets.legacy_asset_claims && account.can_play,
      reciclon: policy.assets.reciclon && account.can_play,
    },
  };
}

interface ProductPolicyContextValue {
  policy: ProductPolicy;
  loading: boolean;
  error: string | null;
}

const ProductPolicyContext = createContext<ProductPolicyContextValue | null>(null);

/** Fetch and revalidate one global policy for the whole application tree. */
export function ProductPolicyProvider({ children }: { children: ReactNode }) {
  const [policy, setPolicy] = useState<ProductPolicy>(SAFE_PRODUCT_POLICY);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let requestController: AbortController | null = null;
    let refreshTimer: number | null = null;
    let retryDelayMs = 5_000;

    const clearRefreshTimer = () => {
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
        refreshTimer = null;
      }
    };

    const scheduleRefresh = (delayMs: number) => {
      clearRefreshTimer();
      refreshTimer = window.setTimeout(() => {
        void loadPolicy();
      }, delayMs);
    };

    async function loadPolicy() {
      if (!active || inFlight) return;
      inFlight = true;
      const controller = new AbortController();
      requestController = controller;

      try {
        const response = await fetch(`${API_BASE}/product/policy`, {
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Policy request failed (${response.status})`);
        }

        const nextPolicy = normalizePolicy(await response.json());
        if (!active) return;

        setPolicy(nextPolicy);
        setError(null);
        retryDelayMs = 5_000;
        scheduleRefresh(60_000);
      } catch (cause) {
        if (!active || controller.signal.aborted) return;

        setPolicy(SAFE_PRODUCT_POLICY);
        setError(cause instanceof Error ? cause.message : "Unable to load product policy");
        scheduleRefresh(retryDelayMs);
        retryDelayMs = Math.min(retryDelayMs * 2, 60_000);
      } finally {
        if (requestController === controller) requestController = null;
        inFlight = false;
        if (active) setLoading(false);
      }
    }

    const revalidateNow = () => {
      if (!active || inFlight) return;
      clearRefreshTimer();
      void loadPolicy();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") revalidateNow();
    };

    window.addEventListener("focus", revalidateNow);
    window.addEventListener("online", revalidateNow);
    document.addEventListener("visibilitychange", handleVisibility);
    void loadPolicy();

    return () => {
      active = false;
      clearRefreshTimer();
      requestController?.abort();
      window.removeEventListener("focus", revalidateNow);
      window.removeEventListener("online", revalidateNow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const contextValue = useMemo(
    () => ({ policy, loading, error }),
    [error, loading, policy],
  );

  return createElement(ProductPolicyContext.Provider, { value: contextValue }, children);
}

export function useProductPolicy(): UseProductPolicyResult {
  const productContext = useContext(ProductPolicyContext);
  if (!productContext) {
    throw new Error("useProductPolicy requires ProductPolicyProvider");
  }

  const {
    capabilities: accountCapabilities,
    hydrated: accountHydrated,
  } = useAccountCapabilities();
  const capabilities = useMemo(
    () => applyAccountCapabilities(productContext.policy, accountCapabilities),
    [accountCapabilities, productContext.policy],
  );

  return {
    globalPolicy: productContext.policy,
    capabilities,
    accountHydrated,
    loading: productContext.loading,
    error: productContext.error,
  };
}
