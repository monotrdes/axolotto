> **Fuente normativa primero:** leer `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md` y
> `docs/IMPLEMENTATION_STATUS_2026-07-15.md` antes de cualquier documento de juego o economía.
> La wiki y los GDD anteriores a 2026-07-15 contienen diseño histórico que no puede
> reactivarse si contradice el ADR.

# Axolotto — juego gratuito y plataforma futura de creación digital

Axolotto combina colección, mascotas y partidas inspiradas en la Lotería mexicana.
El baseline vigente es gratuito y no económico: sin entradas pagadas, premios con
valor, cashout, jackpot, yield, marketplace ni artículos aleatorios comprados.
Blockchain permanece como infraestructura futura de transparencia/propiedad, no
como promesa de inversión o retiro.

## Product safety source of truth

1. `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md` — decisión normativa aceptada.
2. `docs/IMPLEMENTATION_STATUS_2026-07-15.md` — controles implementados y bloqueos.
3. `docs/AUDITORIA_INTEGRAL_2026-07-15.md` — evidencia y riesgos de origen.
4. GDD, VIP, tokenomics, wiki económica y simulaciones anteriores — **históricos**
   cuando entren en conflicto con los documentos anteriores.

`PRODUCT_MODE=non_gambling` es el baseline gratuito estricto. Las rutas legacy de
checkout, pagos, P2P, staking/VIP con rendimiento y recompensas tokenizadas sólo
pueden existir en `legacy_simulation` + chain local. Un futuro piloto de creadores
debe usar rutas, ledger fiat y gates de lanzamiento nuevos; nunca reactivar las
rutas legacy cambiando variables de entorno.

## Architecture

```
axolotto/
├── backend/          FastAPI + SQLModel + PostgreSQL 16  (Docker, port 8001)
├── frontend/         Next.js 16 + React 19 + Tailwind 4  (PM2, port 3000)
├── contracts/        Solidity + Foundry                   (Anvil/Polygon Amoy staging)
├── tools/taskboard/  Python stdlib + vanilla JS Kanban    (autonomous AI agents)
└── docs/             Plans, GDD, architecture docs
```

- **Reverse proxy**: Nginx — `api.axolot.to` → localhost:8001
- **DB**: PostgreSQL in Docker, exposed on `127.0.0.1:5433`
- **Blockchain**: Local Anvil (chain 31337) or Polygon Amoy staging (chain 80002)
- **Auth**: Privy JWT (social login + self-custodial wallets)

## Stack

| Layer | Technology |
|-------|-----------|
| Backend | FastAPI (async), SQLModel ORM, Alembic, Web3.py, Python 3.12 |
| Frontend | Next.js 16.2 App Router, React 19, TypeScript 5, Tailwind CSS 4 |
| Contracts | Solidity, Foundry (forge + anvil), 14 contracts in `contracts/src/` |
| Auth | Privy (@privy-io/react-auth), JWT via `Authorization: Bearer …` |
| Web3 FE | Viem 2.47 (no ethers.js) |
| Payments | Código legacy deshabilitado; PSP del futuro piloto aún no elegido |
| Infra | Docker Desktop, PM2, Nginx, Windows |

## Units of value

- **AXF** — crédito cerrado futuro; no transferible ni retirable; compras apagadas.
- **FRJ** — utilidad/progresión no retirable; recompensas tokenizadas apagadas en el baseline.
- **Creator Earnings MXN** — pasivo fiat futuro atribuible a ventas concretas; aún no existe.
- **Starter de práctica** — DB-only, no transferible y sin valor económico.

## Critical Rules (ALL agents must follow)

1. **Product safety**: never re-enable paid entries, prizes, jackpot, cashout, P2P,
   paid random rewards, passive yield or legacy checkout in `non_gambling`.
2. **Never push to main/master** — work on feature branches, merge to `dev`.
3. **Conventional Commits**: `feat(scope): desc`, `fix(scope): desc`, `docs:`, `refactor:`.
4. **Backend concurrency**: always `SELECT FOR UPDATE` on Wallet/Inventory before mutation.
5. **Replay protection**: insert into `ProcessedTransaction` (UNIQUE) before crediting.
6. **Randomness**: `random.SystemRandom()` exclusively — never `random.random()`.
7. **Contract addresses**: never hardcode — use environment/configuration.
8. **Privy auth**: verify authentication and server-derived account capabilities before mutation.
9. **Taskboard isolation**: taskboard changes stay in `tools/taskboard/`.
10. **Worktrees**: agents work in isolated worktrees when the workflow provides one.
11. **Do NOT start servers** from agent tasks — use tests or static analysis.
12. **Changelog on merge**: every merge to `dev` must update `wiki/CHANGELOG.md`.

## Taskboard (Kanban)

- Tablero visual en http://localhost:8181 — se gestiona SOLO manualmente con `/taskboard <acción>` (skill de invocación manual, corre en fork con Haiku).
- Ciclo: wishes → concepts → planning → doing → review → done.
- **NUNCA commit/merge sin aprobación explícita del usuario** cuando hay trabajo en `review` (aprobación: "ok", "dale", "aprobado", "commit", "merge", "perfecto").
- `done` = aprobado + commiteado + mergeado a develop. No mover a `done` sin aprobación.
- Worktrees de tareas en `D:\Axolotto_2026\.axolotto_worktrees\<task-id>\`.

## Key Backend Files

| File | Purpose |
|------|---------|
| `backend/app/main.py` | FastAPI app, legacy startup DDL, CORS |
| `backend/app/api/v1/endpoints/bank.py` | Legacy wallet/dual-currency operations; gated |
| `backend/app/api/v1/endpoints/game.py` | Game lifecycle; economic paths gated |
| `backend/app/api/v1/endpoints/multiplayer.py` | Rooms, lobby, real-time games |
| `backend/app/api/v1/endpoints/shop.py` | Legacy store/boosters; prohibited in baseline |
| `backend/app/api/v1/endpoints/checkout.py` | Legacy local-only checkout; prohibited in baseline |
| `backend/app/api/v1/endpoints/market.py` | Legacy local-only P2P; prohibited in baseline |
| `backend/app/api/v1/endpoints/incubation.py` | Axolotito breeding/incubation |
| `backend/app/api/v1/endpoints/codes.py` | Promo code redemption |
| `backend/app/services/web3_service.py` | Blockchain RPC, contract calls |
| `backend/app/services/bank_service.py` | Legacy wallet logic, dual-currency |
| `backend/app/services/game_logic.py` | Core game rules engine |
| `backend/app/services/vip_scheduler.py` | Legacy VIP/yield; prohibited in baseline |
| `backend/app/models/economy.py` | Legacy purchase/ledger models; not creator ledger |
| `backend/app/core/config.py` | Product policy plus legacy economy constants |

## Key Frontend Files

| File | Purpose |
|------|---------|
| `frontend/app/page.tsx` | Main game UI, tab switcher |
| `frontend/app/layout.tsx` | Root layout, PrivyProvider |
| `frontend/components/PlayMode.tsx` | Core gameplay component |
| `frontend/components/ui/LoteriaBoard.tsx` | 4×4 card grid renderer |
| `frontend/components/BoardEditor.tsx` | Board creation/editing |
| `frontend/components/Store.tsx` | Gated legacy store |
| `frontend/components/Inventory.tsx` | Player inventory |
| `frontend/components/CryptoCheckout.tsx` | Disabled legacy MoonPay integration |
| `frontend/components/MarketP2P.tsx` | Disabled legacy P2P trading |
| `frontend/components/MultiplayerLobby.tsx` | Multiplayer lobby |
| `frontend/hooks/useBlockchainEvents.ts` | On-chain event listeners |
| `frontend/hooks/useMoonPayWidget.ts` | Disabled legacy MoonPay hook |

## Key Contracts

| Contract | Purpose |
|----------|---------|
| `Frijolito.sol` | FRJ token (ERC-20) |
| `Axoficha.sol` | AXF token (ERC-20) |
| `Webitos.sol` | Egg NFTs (ERC-721) |
| `Axolotitos.sol` | Axolotito NFTs with DNA encoding |
| `CartasLoteria.sol` | Lottery card NFTs |
| `TablasLoteria.sol` | Lottery board escrow |
| `Sobrecito.sol` | Booster pack logic |
| `Consumables.sol` | In-game consumable items |
| `GameController.sol` | Central game orchestrator |

## Additional Resources

- **Accepted product model**: `docs/ADR-001-NON_GAMBLING_PRODUCT_MODEL.md`
- **Implementation status**: `docs/IMPLEMENTATION_STATUS_2026-07-15.md`
- **Legacy GDD/VIP docs**: `docs/completed/` — historical unless reconciled with ADR-001
- **Architecture plans**: `docs/plan_*.md`
- **Taskboard docs**: `docs/completed/plan_*taskboard*.md`
- **Handoff notes**: `HANDOFF_ANTIGRAVITY.md`
- **Agent definitions**: `.claude/agents/*.md` — specialized sub-agents
- **Restart script**: `.\reiniciar.ps1` from repo root (Windows PowerShell)
