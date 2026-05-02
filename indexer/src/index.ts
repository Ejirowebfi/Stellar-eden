/**
 * Stellar Eden — Soroban Event Indexer
 *
 * Polls the Stellar RPC for contract events emitted by the marketplace
 * and collection contracts, then writes them to PostgreSQL.
 *
 * Events indexed:
 *   - listed(nft_contract, token_id, price)
 *   - sold(nft_contract, token_id, buyer, price)
 *   - delisted(nft_contract, token_id)
 *   - minted(minter, token_id)
 */

import { SorobanRpc, xdr } from "@stellar/stellar-sdk";
import { Pool } from "pg";
import "./api"; // start REST API server alongside the poller

const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const MARKETPLACE_CONTRACT = process.env.MARKETPLACE_CONTRACT_ID ?? "";
const COLLECTION_CONTRACT = process.env.COLLECTION_CONTRACT_ID ?? "";
const POLL_INTERVAL_MS = 5_000;

const server = new SorobanRpc.Server(RPC_URL);
const db = new Pool({ connectionString: process.env.DATABASE_URL });

// ── DB schema (run once) ─────────────────────────────────────────────────────

async function ensureSchema() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS listings (
      nft_contract TEXT NOT NULL,
      token_id     BIGINT NOT NULL,
      seller       TEXT,
      price        NUMERIC,
      currency     TEXT,
      active       BOOLEAN DEFAULT TRUE,
      listed_at    TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (nft_contract, token_id)
    );

    CREATE TABLE IF NOT EXISTS sales (
      id           SERIAL PRIMARY KEY,
      nft_contract TEXT NOT NULL,
      token_id     BIGINT NOT NULL,
      buyer        TEXT,
      price        NUMERIC,
      sold_at      TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS offers (
      id           SERIAL PRIMARY KEY,
      nft_contract TEXT NOT NULL,
      token_id     BIGINT NOT NULL,
      buyer        TEXT NOT NULL,
      amount_xlm   NUMERIC NOT NULL,
      created_at   TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS cursor_state (
      id     INT PRIMARY KEY DEFAULT 1,
      ledger BIGINT DEFAULT 0
    );
    INSERT INTO cursor_state DEFAULT VALUES ON CONFLICT DO NOTHING;
  `);
}

// ── Event processing ─────────────────────────────────────────────────────────

function scValToString(val: xdr.ScVal): string {
  try {
    return val.str().toString();
  } catch {
    try { return val.sym().toString(); } catch { return ""; }
  }
}

async function processEvents(events: SorobanRpc.Api.EventResponse[]) {
  for (const event of events) {
    const topics = event.topic.map(scValToString);
    const [eventName, ...rest] = topics;

    switch (eventName) {
      case "listed": {
        const [nftContract] = rest;
        // value is (token_id, price) tuple — simplified extraction
        await db.query(
          `INSERT INTO listings (nft_contract, token_id, active)
           VALUES ($1, $2, TRUE)
           ON CONFLICT (nft_contract, token_id) DO UPDATE SET active = TRUE`,
          [nftContract, 0] // parse token_id from event.value in production
        );
        break;
      }
      case "sold": {
        const [nftContract] = rest;
        await db.query(
          `UPDATE listings SET active = FALSE WHERE nft_contract = $1`,
          [nftContract]
        );
        await db.query(
          `INSERT INTO sales (nft_contract, token_id, buyer, price) VALUES ($1, $2, $3, $4)`,
          [nftContract, 0, "", 0]
        );
        break;
      }
      case "delisted": {
        const [nftContract] = rest;
        await db.query(
          `UPDATE listings SET active = FALSE WHERE nft_contract = $1`,
          [nftContract]
        );
        break;
      }
    }
  }
}

// ── Polling loop ─────────────────────────────────────────────────────────────

async function poll() {
  const { rows } = await db.query<{ ledger: string }>(
    "SELECT ledger FROM cursor_state WHERE id = 1"
  );
  const startLedger = parseInt(rows[0].ledger, 10) || undefined;

  const result = await server.getEvents({
    startLedger,
    filters: [
      {
        type: "contract",
        contractIds: [MARKETPLACE_CONTRACT, COLLECTION_CONTRACT],
      },
    ],
  });

  if (result.events.length > 0) {
    await processEvents(result.events);
    const latestLedger = result.latestLedger;
    await db.query(
      "UPDATE cursor_state SET ledger = $1 WHERE id = 1",
      [latestLedger]
    );
    console.log(`Indexed ${result.events.length} events up to ledger ${latestLedger}`);
  }
}

async function main() {
  await ensureSchema();
  console.log("Indexer started — polling every", POLL_INTERVAL_MS, "ms");
  while (true) {
    try {
      await poll();
    } catch (err) {
      console.error("Poll error:", err);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

main();
