# Axolotto Project Brief (auto-injected on session start)
# Updated: 2026-07-18 — non-gambling product cutover

## Project Identity

- **Name**: Axolotto — free collection/gameplay experience and future digital-creation platform
- **Repo**: `D:\Axolotto_2026\axolotto`
- **Active integration branch**: `dev`
- **Runtime**: Windows + Docker Desktop + PM2 + Nginx

## Normative Product Decision

Read these in order before proposing economy, commerce or gameplay changes:

1. `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md`
2. `docs/IMPLEMENTATION_STATUS_2026-07-15.md`
3. `docs/AUDITORIA_INTEGRAL_2026-07-15.md`

The accepted baseline is free and non-economic: no paid entry, prize with value,
jackpot, cashout, P2P, paid random reward, passive yield or tokenized promotion.
The legacy economy remains in the repository for local simulation and migration
only. Older GDD, VIP, tokenomics, wiki and simulation documents are historical
whenever they conflict with ADR-001.

## Architecture at a Glance

- **Backend**: FastAPI + SQLModel + PostgreSQL (Docker, port 8001)
- **Frontend**: Next.js 16 + React 19 + Tailwind 4 (PM2, port 3000)
- **Contracts**: Solidity + Foundry (Anvil local / testnet)
- **Auth**: Privy JWT; public wallet linking currently disabled by account policy
- **Taskboard**: self-hosted Kanban with AI agents

## Current Safe Mode

- `PRODUCT_MODE=non_gambling`
- CPU/tutorial are free and do not charge, mint or award token value.
- Payments, checkout, marketplace, VIP sales, staking yield, paid gameplay,
  token rewards and risky asset mutations fail closed.
- Existing checkout/payment/P2P routes may mount only in
  `legacy_simulation` with a local chain.
- AXF/FRJ are non-transferable contracts, but all public economy remains off.
- Creator Earnings MXN, fixed catalog, PSP/KYC and fiat double-entry ledger do
  not exist yet and must be built as new domains.

## Current Priorities

1. Keep the strict free baseline impossible to bypass with environment flags.
2. Repair reproducible database bootstrap and establish a green test baseline.
3. Finish free onboarding/UX without wallet, purchase or blockchain claims.
4. Implement age/legal-consent plumbing and moderation before a public youth/social beta.
5. Design a separate creator pilot only after entity, counsel, PSP and accounting decisions.

## Active Gotchas

- Alembic history does not create several tables before altering them; do not
  patch only the first failure. Plan a clean baseline plus an existing-DB transition.
- Runtime `create_all` and dynamic DDL still compete with Alembic.
- `/auth/sync` returns `account_capabilities`; the frontend does not yet combine
  them with global product capabilities.
- `CHAIN_ECONOMY_AUTHORITATIVE` describes a target, not completed finality/indexing.
- Compatibility aliases AXG/GAL remain in legacy code; use AXF/FRJ in new code.
- Never commit or merge taskboard review work without explicit user approval.
