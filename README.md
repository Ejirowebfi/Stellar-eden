# Stellar Eden — NFT Marketplace & Launchpad

A decentralized NFT marketplace and launchpad built on the Stellar blockchain using Soroban smart contracts, inspired by Magic Eden.

## Stack

| Layer | Technology |
|---|---|
| Smart Contracts | Rust / Soroban |
| Frontend | Next.js 14, TypeScript, Tailwind CSS |
| Wallet | Freighter, Albedo, xBull |
| Backend/Indexer | Node.js, PostgreSQL |
| Blockchain SDK | stellar-sdk, @stellar/freighter-api |

## Project Structure

```
stellar-eden/
├── contracts/          # Soroban smart contracts (Rust)
│   ├── marketplace/    # Core marketplace contract
│   └── collection/     # NFT collection/token contract
├── frontend/           # Next.js application
│   ├── src/
│   │   ├── components/ # React components
│   │   ├── hooks/      # Custom hooks (wallet, contract)
│   │   └── lib/        # SDK helpers
└── indexer/            # Off-chain event indexer (Node.js)
```

## Quick Start

See each sub-directory for setup instructions.
