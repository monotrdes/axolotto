# Axolotto Campaign — implemented development slice

The `codex/axolotto-campaign` branch is a free, server-authoritative campaign
separate from legacy paid/economic systems. Its home is `/play/campaign`.

## Player journey

- Supabase account access supports Google and email OTP. Provider subjects map
  to internal users; email never merges accounts. The isolated legacy recovery
  screen requires fresh proof of both Supabase and Privy access.
- Local builds made by `reiniciar.ps1` also expose one explicit development
  account. The backend accepts it only with `ALLOW_DEV_AUTH=true` and
  `BLOCKCHAIN_MODE=local`; production builds never show it.
- Authenticated bootstrap atomically repairs or creates one DB-only Axolotito
  and one valid 16-card board. Closing, retrying, concurrent requests, or an old
  `tutorial_completed` flag cannot duplicate a complete starter pair.
- The first-run flow is profile → persisted free egg appearance → Axolotito name
  → board reveal → optional guided marking practice → campaign map.
- Map, Team, Collection and Today are the permanent navigation. Levels 3, 6 and
  9 grant both a board and its usable slot. The level-6 workshop treats unlocked
  card designs as reusable blueprints rather than consumable inventory.

## Live Lotería

Twelve versioned levels form four regions. Player input is real: the server
stores the private deck, reveals only called cards, validates marks and patterns,
advances rivals by server clock, and records a result exactly once. Pause also
pauses rivals. Disconnects auto-pause after a heartbeat grace; another device
must explicitly take control. Replays preserve per-level best stars and do not
repeat first-clear grants.

Focus controls highlight duration, Agility controls the call interval, Stamina
controls aid charges and Luck grants one announced rescue. They never reject a
correct tap or alter the deck. Salinity is excluded. Replay assistance reduces
announced rival accuracy only after two consecutive losses. Auto-mark caps the
attempt at two stars without lowering a previous record.

The daily challenge gives everyone the same stored deck and loaned equipment for
the Mexico City calendar day. Missions, streak recovery, weekly progress, lunar
calendar, community echoes and referrals use server-recorded activities and only
closed cosmetics. Referral milestones remain pending until an idempotent,
server-side anti-fraud decision approves them; player requests cannot grant the
reward directly. There are no leaderboards in this slice.

## Safety boundaries

Campaign services do not read or mutate wallets, energy, staking, token ledgers,
paid inventory, checkout, marketplace, jackpot, P2P or transferable assets.
Defeat and abandonment remove nothing. Creator commerce remains a separately
gated future system and has no campaign route or button.

## Running locally

From the repository root:

```powershell
.\reiniciar.ps1 axo
```

Then open `http://localhost:3000/play/campaign` and choose **Entrar en esta
computadora**. The backend boot command safely upgrades a versioned database; on
a truly empty local database it creates the complete metadata baseline, stamps
the Alembic head, and seeds exactly the canonical 54-card catalog. It refuses to
stamp a non-empty unversioned database.

For Google/email configuration and SMTP requirements, see
`docs/CAMPAIGN_AUTH_SETUP.md`.

## Verification

- Auth, starter/journey, live session and legacy campaign regression tests.
- Fresh empty-database bootstrap with exactly 54 canonical cards.
- Next.js production build, strict TypeScript, focused ESLint, Compose config and
  PowerShell parser checks.

The 12-level difficulty curve is an initial calibration. It still requires
large simulations and real usability telemetry before a public balance claim.
