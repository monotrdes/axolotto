export interface AccountCapabilities {
  can_play: boolean;
  age_assured: boolean;
  legal_consents_current: boolean;
  guardian_consent_required: boolean;
  can_use_embedded_wallet: boolean;
  can_purchase: boolean;
  can_use_marketplace: boolean;
  can_publish_for_sale: boolean;
  can_receive_payouts: boolean;
}

export const SAFE_ACCOUNT_CAPABILITIES: AccountCapabilities = {
  can_play: false,
  age_assured: false,
  legal_consents_current: false,
  guardian_consent_required: false,
  can_use_embedded_wallet: false,
  can_purchase: false,
  can_use_marketplace: false,
  can_publish_for_sale: false,
  can_receive_payouts: false,
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

/** Only a literal server boolean `true` grants a capability. */
export function normalizeAccountCapabilities(value: unknown): AccountCapabilities {
  const record = asRecord(value);
  return {
    can_play: record?.can_play === true,
    age_assured: record?.age_assured === true,
    legal_consents_current: record?.legal_consents_current === true,
    guardian_consent_required: record?.guardian_consent_required === true,
    can_use_embedded_wallet: record?.can_use_embedded_wallet === true,
    can_purchase: record?.can_purchase === true,
    can_use_marketplace: record?.can_use_marketplace === true,
    can_publish_for_sale: record?.can_publish_for_sale === true,
    can_receive_payouts: record?.can_receive_payouts === true,
  };
}

export function canSpendStoreCurrency(
  currency: unknown,
  capabilities: AccountCapabilities,
): boolean {
  if (typeof currency !== "string") return false;
  const normalized = currency.trim().toLowerCase();
  if (["axoficha", "axogema", "axf", "axg"].includes(normalized)) {
    return capabilities.can_purchase;
  }
  return ["frijolito", "gema_alga", "frj", "gal"].includes(normalized);
}
