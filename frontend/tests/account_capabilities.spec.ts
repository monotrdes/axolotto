import { expect, test } from "@playwright/test";
import {
  SAFE_ACCOUNT_CAPABILITIES,
  canSpendStoreCurrency,
  normalizeAccountCapabilities,
} from "../lib/accountCapabilities";
import {
  SAFE_PRODUCT_POLICY,
  applyAccountCapabilities,
  type ProductPolicy,
} from "../hooks/useProductPolicy";

test("malformed or partial payloads fail closed", () => {
  for (const value of [undefined, null, [], "true", 1]) {
    expect(normalizeAccountCapabilities(value)).toEqual(SAFE_ACCOUNT_CAPABILITIES);
  }

  expect(normalizeAccountCapabilities({ can_play: "true", can_purchase: 1 })).toEqual(
    SAFE_ACCOUNT_CAPABILITIES,
  );
});

test("only literal true grants a known key", () => {
  const capabilities = normalizeAccountCapabilities({
    can_play: true,
    can_purchase: true,
    can_use_embedded_wallet: false,
    unknown_grant: true,
  });

  expect(capabilities.can_play).toBe(true);
  expect(capabilities.can_purchase).toBe(true);
  expect(capabilities.can_use_embedded_wallet).toBe(false);
  expect(Object.keys(capabilities)).not.toContain("unknown_grant");
});

test("a later partial hydration revokes prior grants", () => {
  const first = normalizeAccountCapabilities({ can_play: true, can_purchase: true });
  const second = normalizeAccountCapabilities({ can_play: true });

  expect(first.can_purchase).toBe(true);
  expect(second.can_purchase).toBe(false);
});

test("gameplay and commerce require their matching account grants", () => {
  const globalPolicy: ProductPolicy = {
    ...SAFE_PRODUCT_POLICY,
    gameplay: {
      ...SAFE_PRODUCT_POLICY.gameplay,
      free_play: true,
      paid_entries: true,
    },
    commerce: {
      ...SAFE_PRODUCT_POLICY.commerce,
      fiat_payments: true,
      crypto_checkout: true,
      player_marketplace: true,
      creator_payouts: true,
    },
  };

  const denied = applyAccountCapabilities(
    globalPolicy,
    normalizeAccountCapabilities({ can_play: true }),
  );
  expect(denied.gameplay.free_play).toBe(true);
  expect(denied.gameplay.paid_entries).toBe(true);
  expect(denied.commerce.fiat_payments).toBe(false);
  expect(denied.commerce.player_marketplace).toBe(false);

  const granted = applyAccountCapabilities(
    globalPolicy,
    normalizeAccountCapabilities({
      can_play: true,
      can_purchase: true,
      can_use_embedded_wallet: true,
      can_use_marketplace: true,
      can_receive_payouts: true,
    }),
  );
  expect(granted.gameplay.paid_entries).toBe(true);
  expect(granted.commerce.fiat_payments).toBe(true);
  expect(granted.commerce.crypto_checkout).toBe(true);
  expect(granted.commerce.player_marketplace).toBe(true);
  expect(granted.commerce.creator_payouts).toBe(true);

  const globallyDisabled = applyAccountCapabilities(
    SAFE_PRODUCT_POLICY,
    normalizeAccountCapabilities({
      can_play: true,
      can_purchase: true,
      can_use_embedded_wallet: true,
      can_use_marketplace: true,
      can_receive_payouts: true,
    }),
  );
  expect(globallyDisabled.gameplay.free_play).toBe(false);
  expect(globallyDisabled.commerce.fiat_payments).toBe(false);
});

test("market browsing and publishing remain separate account grants", () => {
  const buyer = normalizeAccountCapabilities({ can_use_marketplace: true });
  expect(buyer.can_use_marketplace).toBe(true);
  expect(buyer.can_publish_for_sale).toBe(false);
});

test("premium and progression currencies use different account gates", () => {
  const player = normalizeAccountCapabilities({ can_play: true });
  const purchaser = normalizeAccountCapabilities({ can_play: true, can_purchase: true });

  expect(canSpendStoreCurrency("axoficha", player)).toBe(false);
  expect(canSpendStoreCurrency("AXF", purchaser)).toBe(true);
  expect(canSpendStoreCurrency("frijolito", player)).toBe(true);
  expect(canSpendStoreCurrency("FRJ", player)).toBe(true);
  expect(canSpendStoreCurrency("unknown", purchaser)).toBe(false);
});
