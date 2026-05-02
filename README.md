# Stellar Eden — NFT Marketplace & Launchpad

A fully decentralized NFT marketplace and launchpad built on the **Stellar blockchain** using **Soroban smart contracts**, inspired by Magic Eden. Stellar Eden enables creators to launch NFT collections and allows users to mint, buy, sell, and discover NFTs — all with Stellar's sub-second finality and near-zero transaction fees.

---

## Table of Contents

- [Overview](#overview)
- [How It Works](#how-it-works)
- [Architecture](#architecture)
- [Smart Contracts](#smart-contracts)
- [Frontend](#frontend)
- [Indexer & API](#indexer--api)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Local Development](#local-development)
- [Environment Variables](#environment-variables)
- [Deployment](#deployment)
- [Security](#security)
- [Roadmap](#roadmap)

---

## Overview

Stellar Eden is a three-layer system:

1. **Soroban Smart Contracts (Rust)** — on-chain source of truth for ownership, listings, and payments.
2. **Next.js Frontend (TypeScript)** — user-facing marketplace UI with wallet integration.
3. **Node.js Indexer + PostgreSQL** — off-chain event indexer that makes the UI fast and queryable.

Key features:
- **Launchpad** — creators deploy NFT collections with whitelist and public sale phases, configurable mint price, royalty percentage, and max supply.
- **Marketplace** — fixed-price listings in XLM or any SEP-41 token (e.g. USDC). NFTs are held in contract custody during a listing, making purchases atomic and trustless.
- **Royalties** — enforced on-chain inside `buy_nft`. The creator receives their royalty cut on every secondary sale automatically.
- **Offers** — buyers can submit off-chain offers on any NFT. Offer data is stored in PostgreSQL and surfaced to the owner.
- **Discovery** — trending collections, floor prices, and volume are computed by the indexer from on-chain events and served via REST API.
- **Wallet support** — Freighter (primary), with the hook architecture ready to extend to Albedo and xBull.

---

## How It Works

### Minting (Launchpad)

1. A creator calls `initialize` on the **Collection Contract**, setting the collection name, symbol, IPFS base URI, max supply, mint price, royalty BPS, and sale phases.
2. The creator calls `set_phase(whitelist=true, public=false)` to open the whitelist sale, then `set_phase(whitelist=false, public=true)` for the public sale.
3. A minter calls `whitelist_mint` (with a proof map) or `public_mint`. The contract:
   - Verifies the active phase.
   - Transfers the mint price from the minter to the creator via the SEP-41 token interface.
   - Increments the supply counter and records the minter as the owner of the new token ID.
   - Emits a `minted` event.

### Listing an NFT

1. The seller calls `list_nft` on the **Marketplace Contract**, specifying the NFT contract address, token ID, price, payment currency, royalty BPS, and creator address.
2. The marketplace contract calls `transfer` on the NFT contract to take custody of the token (escrow model).
3. A `Listing` struct is written to Soroban persistent storage keyed by `(nft_contract, token_id)`.
4. A `listed` event is emitted and picked up by the indexer.

### Buying an NFT

1. The buyer calls `buy_nft` on the Marketplace Contract.
2. The contract:
   - Loads the `Listing` from storage.
   - Calculates the platform fee (e.g. 2.5%) and creator royalty (e.g. 5%).
   - Pulls the full price from the buyer via `token.transfer`.
   - Distributes: platform fee → admin wallet, royalty → creator, remainder → seller.
   - Transfers the NFT from contract custody to the buyer.
   - Removes the listing from storage.
   - Emits a `sold` event.

### Delisting

The seller calls `delist_nft`. The contract verifies the caller is the original seller, returns the NFT from custody, and removes the listing.

### Offer Flow

Offers are off-chain. The buyer submits an offer via `POST /api/offers`. The offer is stored in PostgreSQL. When the owner accepts (future work), a `list_nft` + `buy_nft` sequence is executed on-chain at the agreed price.

### Indexer

The indexer polls `getEvents` on the Stellar RPC every 5 seconds, filtering for events from the marketplace and collection contracts. It writes `listed`, `sold`, `delisted`, and `minted` events into PostgreSQL tables. The Next.js API routes query these tables to serve the frontend — this is what makes collection discovery and floor price calculations fast without hitting the chain on every page load.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                         Browser                              │
│                                                              │
│  Next.js 14 (App Router)                                     │
│  ┌─────────────┐  ┌──────────┐  ┌──────────┐  ┌─────────┐  │
│  │WalletButton │  │ NFTCard  │  │Listing   │  │Offer    │  │
│  │             │  │(buy_nft) │  │Modal     │  │Flow     │  │
│  └──────┬──────┘  └────┬─────┘  └────┬─────┘  └────┬────┘  │
│         └──────────────┴─────────────┴──────────────┘       │
│                         useWallet hook                       │
│                         lib/contract.ts                      │
└──────────────────────────────┬───────────────────────────────┘
                               │ XDR transactions (stellar-sdk)
               ┌───────────────▼───────────────┐
               │        Stellar RPC Node        │
               │  (soroban-testnet / mainnet)   │
               └───────────────┬───────────────┘
                               │ Soroban contract events
               ┌───────────────▼───────────────┐
               │      Node.js Indexer           │
               │  polls getEvents() every 5s    │
               │  indexer/src/index.ts          │
               └───────────────┬───────────────┘
                               │ SQL writes
               ┌───────────────▼───────────────┐
               │          PostgreSQL            │
               │  listings, sales, offers       │
               └───────────────┬───────────────┘
                               │ REST queries
               ┌───────────────▼───────────────┐
               │   Next.js API Routes           │
               │  /api/listings                 │
               │  /api/collections              │
               │  /api/offers                   │
               └───────────────────────────────┘
```

**Design decisions:**
- The chain is the source of truth for ownership and payments. The indexer only caches state for fast reads.
- NFTs are held in marketplace contract custody during a listing (escrow model), making `buy_nft` atomic — no partial fills, no front-running.
- Royalties are enforced inside the contract and cannot be bypassed by the seller.
- The frontend never reads listings directly from the chain for discovery — it queries the indexer API, which is orders of magnitude faster.

---

## Smart Contracts

Located in `contracts/`. Built with Rust and the Soroban SDK.

### Marketplace Contract (`contracts/marketplace/`)

Handles the full trading lifecycle.

| Function | Description |
|---|---|
| `initialize(admin, fee_bps)` | One-time setup. Sets the platform fee in basis points (e.g. 250 = 2.5%). Panics on re-init. |
| `list_nft(seller, nft_contract, token_id, price, currency, royalty_bps, creator)` | Transfers NFT custody to the contract and creates a `Listing` in persistent storage. Requires `seller.require_auth()`. |
| `buy_nft(buyer, nft_contract, token_id)` | Atomically splits payment and transfers NFT to buyer. Requires `buyer.require_auth()`. |
| `delist_nft(seller, nft_contract, token_id)` | Returns NFT to seller and removes listing. Requires `seller.require_auth()` and verifies seller identity. |
| `get_listing(nft_contract, token_id)` | Read-only view of a listing. |
| `set_fee(fee_bps)` | Admin-only fee update. |

**Payment split in `buy_nft`:**
```
platform_fee  = price × fee_bps / 10_000   → admin
royalty       = price × royalty_bps / 10_000 → creator
seller_amount = price - platform_fee - royalty → seller
```

### Collection Contract (`contracts/collection/`)

Manages NFT minting, ownership, and metadata.

| Function | Description |
|---|---|
| `initialize(config)` | Sets collection metadata, max supply, mint price, royalty BPS, base URI. Requires creator auth. |
| `whitelist_mint(minter, proof)` | Mints during whitelist phase. Verifies minter is in the proof map. |
| `public_mint(minter)` | Mints during public sale phase. Open to anyone. |
| `transfer(from, to, token_id)` | Transfers ownership. Requires `from.require_auth()` and verifies ownership. |
| `owner_of(token_id)` | Returns the current owner address. |
| `token_uri(token_id)` | Returns the IPFS metadata URI for a token. |
| `total_supply()` | Returns the number of minted tokens. |
| `set_phase(whitelist, public)` | Admin toggles sale phases. |
| `get_config()` | Returns the full collection configuration. |

**Building the contracts:**
```bash
# Install Soroban CLI
cargo install --locked soroban-cli

# Build both contracts
cargo build --target wasm32-unknown-unknown --release

# Output: target/wasm32-unknown-unknown/release/marketplace.wasm
#         target/wasm32-unknown-unknown/release/collection.wasm
```

---

## Frontend

Located in `frontend/`. Built with Next.js 14 App Router, TypeScript, and Tailwind CSS.

### Key Files

| File | Purpose |
|---|---|
| `src/hooks/useWallet.ts` | Freighter wallet connection hook. Manages `publicKey`, `connected`, `connecting`, and `error` state. Exposes `connect()`, `disconnect()`, and `signTransaction()`. |
| `src/lib/contract.ts` | Soroban transaction builder. Generic `invokeContract()` pipeline: build → simulate → assemble → sign → submit → poll. Exports `buyNft`, `listNft`, `delistNft`. |
| `src/components/WalletButton.tsx` | Connect/disconnect button. Shows truncated public key when connected. |
| `src/components/NFTCard.tsx` | Displays an NFT with price and a Buy Now button. Calls `buyNft()` and shows pending/success/error states. |
| `src/components/ListingModal.tsx` | Floating modal for sellers to list an NFT by token ID and price. Calls `listNft()`. |
| `src/components/OfferFlow.tsx` | Lets buyers submit off-chain offers via `POST /api/offers`. |
| `src/app/page.tsx` | Homepage with trending listings grid. |
| `src/app/collection/[contractId]/page.tsx` | Dynamic collection detail page. Fetches active listings from `/api/listings?collection=...`. |

### Transaction Flow (lib/contract.ts)

```typescript
// 1. Fetch account sequence number
const account = await server.getAccount(callerPublicKey);

// 2. Build the Soroban operation
const tx = new TransactionBuilder(account, { fee, networkPassphrase })
  .addOperation(new Contract(contractId).call(method, ...args))
  .setTimeout(30)
  .build();

// 3. Simulate to get resource footprint (required by Soroban)
const simResult = await server.simulateTransaction(tx);

// 4. Assemble with footprint
const preparedTx = SorobanRpc.assembleTransaction(tx, simResult).build();

// 5. Sign with Freighter
const signedXdr = await signTransaction(preparedTx.toXDR(), { networkPassphrase });

// 6. Submit and poll for confirmation
const submitted = await server.sendTransaction(...);
// polls getTransaction() until status !== NOT_FOUND
```

### Running the Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
npm run build      # production build
```

---

## Indexer & API

Located in `indexer/`. A Node.js service with two responsibilities:

### Event Poller (`src/index.ts`)

Polls `server.getEvents()` every 5 seconds for events from the marketplace and collection contracts. Processes:

| Event | Action |
|---|---|
| `listed` | Inserts/updates row in `listings` table with `active = TRUE` |
| `sold` | Sets `active = FALSE` in `listings`, inserts row in `sales` |
| `delisted` | Sets `active = FALSE` in `listings` |
| `minted` | (extensible — can populate a `tokens` table) |

Tracks the last processed ledger in `cursor_state` to avoid re-processing events on restart.

### REST API (`src/api.ts`)

An Express server running on port 4000.

| Endpoint | Description |
|---|---|
| `GET /listings?collection=C...&limit=50` | Active listings, optionally filtered by collection |
| `GET /collections/trending` | Top 20 collections by volume with floor price |
| `GET /offers?collection=C...&token_id=1` | Offers for a specific token |
| `POST /offers` | Submit a new offer `{ nft_contract, token_id, buyer, amount_xlm }` |

### Database Schema

```sql
CREATE TABLE listings (
  nft_contract TEXT NOT NULL,
  token_id     BIGINT NOT NULL,
  seller       TEXT,
  price        NUMERIC,
  currency     TEXT,
  active       BOOLEAN DEFAULT TRUE,
  listed_at    TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (nft_contract, token_id)
);

CREATE TABLE sales (
  id           SERIAL PRIMARY KEY,
  nft_contract TEXT NOT NULL,
  token_id     BIGINT NOT NULL,
  buyer        TEXT,
  price        NUMERIC,
  sold_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE offers (
  id           SERIAL PRIMARY KEY,
  nft_contract TEXT NOT NULL,
  token_id     BIGINT NOT NULL,
  buyer        TEXT NOT NULL,
  amount_xlm   NUMERIC NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE cursor_state (
  id     INT PRIMARY KEY DEFAULT 1,
  ledger BIGINT DEFAULT 0
);
```

---

## Project Structure

```
stellar-eden/
├── Cargo.toml                              # Rust workspace
├── .env.example                            # Environment variable template
├── .gitignore
├── docker-compose.yml                      # Local dev: Postgres + Indexer
│
├── contracts/
│   ├── marketplace/
│   │   ├── Cargo.toml
│   │   └── src/lib.rs                      # list_nft, buy_nft, delist_nft
│   └── collection/
│       ├── Cargo.toml
│       └── src/lib.rs                      # mint phases, ownership, metadata
│
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── next.config.js
│   └── src/
│       ├── app/
│       │   ├── layout.tsx                  # Root layout
│       │   ├── page.tsx                    # Homepage / trending
│       │   ├── globals.css
│       │   ├── collection/[contractId]/
│       │   │   └── page.tsx                # Collection detail page
│       │   └── api/
│       │       ├── listings/route.ts       # GET /api/listings
│       │       ├── collections/route.ts    # GET /api/collections
│       │       └── offers/route.ts         # GET/POST /api/offers
│       ├── components/
│       │   ├── WalletButton.tsx
│       │   ├── NFTCard.tsx
│       │   ├── ListingModal.tsx
│       │   └── OfferFlow.tsx
│       ├── hooks/
│       │   └── useWallet.ts                # Freighter wallet hook
│       └── lib/
│           └── contract.ts                 # Soroban tx builder
│
└── indexer/
    ├── package.json
    ├── tsconfig.json
    ├── Dockerfile
    └── src/
        ├── index.ts                        # Event poller + DB schema
        └── api.ts                          # Express REST API
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Smart Contracts | Rust, Soroban SDK 21, `wasm32-unknown-unknown` |
| Frontend Framework | Next.js 14 (App Router), React 18, TypeScript |
| Styling | Tailwind CSS 3 |
| Wallet | `@stellar/freighter-api` (Freighter extension) |
| Blockchain SDK | `@stellar/stellar-sdk` 12 |
| Indexer Runtime | Node.js 20, TypeScript |
| Indexer API | Express 4 |
| Database | PostgreSQL 16 |
| Containerization | Docker, Docker Compose |

---

## Local Development

### Prerequisites

- [Rust](https://rustup.rs/) + `wasm32-unknown-unknown` target
- [Soroban CLI](https://soroban.stellar.org/docs/getting-started/setup)
- Node.js 20+
- Docker (for PostgreSQL)

### 1. Start Infrastructure

```bash
# Start PostgreSQL (and indexer once contracts are deployed)
docker compose up -d postgres
```

### 2. Build & Deploy Contracts (Testnet)

```bash
# Add wasm target
rustup target add wasm32-unknown-unknown

# Build
cargo build --target wasm32-unknown-unknown --release

# Fund a testnet account
soroban keys generate deployer --network testnet
soroban keys fund deployer --network testnet

# Deploy marketplace contract
soroban contract deploy \
  --wasm target/wasm32-unknown-unknown/release/marketplace.wasm \
  --network testnet \
  --source deployer

# Deploy collection contract
soroban contract deploy \
  --wasm target/wasm32-unknown-unknown/release/collection.wasm \
  --network testnet \
  --source deployer

# Initialize marketplace (replace with your contract IDs)
soroban contract invoke \
  --id <MARKETPLACE_CONTRACT_ID> \
  --network testnet \
  --source deployer \
  -- initialize \
  --admin <YOUR_ADDRESS> \
  --fee_bps 250
```

### 3. Configure Environment

```bash
cp .env.example .env
# Fill in MARKETPLACE_CONTRACT_ID, COLLECTION_CONTRACT_ID
```

### 4. Start the Indexer

```bash
cd indexer
npm install
npm run dev
# Listening on :4000, polling Stellar RPC every 5s
```

### 5. Start the Frontend

```bash
cd frontend
npm install
npm run dev
# http://localhost:3000
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in the values:

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_STELLAR_RPC_URL` | Stellar RPC endpoint (testnet or mainnet) |
| `NEXT_PUBLIC_NETWORK_PASSPHRASE` | Network passphrase |
| `NEXT_PUBLIC_MARKETPLACE_CONTRACT_ID` | Deployed marketplace contract address |
| `NEXT_PUBLIC_COLLECTION_CONTRACT_ID` | Deployed collection contract address |
| `NEXT_PUBLIC_XLM_CONTRACT_ID` | Native XLM SEP-41 wrapper contract address |
| `DATABASE_URL` | PostgreSQL connection string |
| `STELLAR_RPC_URL` | RPC URL for the indexer (server-side) |
| `MARKETPLACE_CONTRACT_ID` | Marketplace contract ID for the indexer |
| `COLLECTION_CONTRACT_ID` | Collection contract ID for the indexer |
| `PORT` | Indexer API port (default: 4000) |

---

## Deployment

### Contracts

Deploy to Stellar Mainnet using the same `soroban contract deploy` commands with `--network mainnet`. Store the resulting contract IDs in your production environment variables.

### Frontend

Deploy to Vercel:
```bash
cd frontend
npx vercel --prod
```
Set all `NEXT_PUBLIC_*` environment variables in the Vercel dashboard.

### Indexer

The indexer has a `Dockerfile`. Build and run it alongside a managed PostgreSQL instance (e.g. Supabase, Neon, or RDS):

```bash
docker build -t stellar-eden-indexer ./indexer
docker run -e DATABASE_URL=... -e MARKETPLACE_CONTRACT_ID=... stellar-eden-indexer
```

Or use `docker compose up` for the full local stack.

---

## Security

| Risk | Mitigation |
|---|---|
| Re-entrancy | Soroban's synchronous execution model prevents re-entrancy |
| Integer overflow | `overflow-checks = true` in the release profile |
| Unauthorized mutations | Every state-changing function calls `address.require_auth()` |
| Double initialization | `initialize()` panics if the `ADMIN` storage key already exists |
| Royalty bypass | Royalty split is computed and enforced inside `buy_nft` — the seller cannot skip it |
| Price manipulation | Price is locked at list time in persistent storage; cannot be changed without delisting |
| Unauthorized delist | `delist_nft` verifies `listing.seller == seller` after auth check |
| Metadata mutability | `base_uri` is set at init; per-token overrides require admin auth |
| Fee griefing | Add an explicit cap (e.g. `assert!(fee_bps <= 1000)`) before mainnet deployment |

**Before mainnet:** commission an external audit of both contracts. The Soroban security model is still maturing and edge cases in storage TTL and auth context should be reviewed by a specialist.

---

## Roadmap

| Phase | Status | Description |
|---|---|---|
| 1 — Contracts | ✅ Done | Marketplace + Collection contracts with full trading lifecycle |
| 2 — Indexer | ✅ Done | Event poller, PostgreSQL schema, REST API |
| 3 — Frontend Core | ✅ Done | Wallet integration, NFT grid, buy/list/delist/offer flows |
| 4 — Collection Pages | 🔄 In Progress | Dynamic collection detail, floor price, volume stats |
| 5 — Offer Acceptance | ⬜ Planned | On-chain offer acceptance flow |
| 6 — Auction Support | ⬜ Planned | Time-limited English auctions in the marketplace contract |
| 7 — Creator Dashboard | ⬜ Planned | Launchpad UI for deploying and managing collections |
| 8 — Audit & Mainnet | ⬜ Planned | External security audit, mainnet deployment |

---

## License

MIT
