/**
 * Indexer REST API — thin Express layer over the PostgreSQL tables.
 * Run alongside index.ts (or import from it).
 */
import express from "express";
import { Pool } from "pg";

const app = express();
app.use(express.json());

const db = new Pool({ connectionString: process.env.DATABASE_URL });

// GET /listings?collection=C...&limit=50
app.get("/listings", async (req, res) => {
  const { collection, limit = "50" } = req.query as Record<string, string>;
  const { rows } = await db.query(
    `SELECT * FROM listings WHERE active = TRUE ${collection ? "AND nft_contract = $1" : ""} ORDER BY listed_at DESC LIMIT $${collection ? 2 : 1}`,
    collection ? [collection, parseInt(limit)] : [parseInt(limit)]
  );
  res.json(rows);
});

// GET /collections/trending
app.get("/collections/trending", async (_req, res) => {
  const { rows } = await db.query(`
    SELECT nft_contract,
           COUNT(*) FILTER (WHERE active)  AS floor_listings,
           MIN(price) FILTER (WHERE active) AS floor_price,
           SUM(price)                        AS volume
    FROM (
      SELECT nft_contract, price, TRUE AS active FROM listings WHERE active
      UNION ALL
      SELECT nft_contract, price, FALSE FROM sales
    ) t
    GROUP BY nft_contract
    ORDER BY volume DESC NULLS LAST
    LIMIT 20
  `);
  res.json(rows);
});

// GET /offers?collection=C...&token_id=1
app.get("/offers", async (req, res) => {
  const { collection, token_id } = req.query as Record<string, string>;
  const { rows } = await db.query(
    `SELECT * FROM offers WHERE nft_contract = $1 AND token_id = $2 ORDER BY amount_xlm DESC`,
    [collection, token_id]
  );
  res.json(rows);
});

// POST /offers
app.post("/offers", async (req, res) => {
  const { nft_contract, token_id, buyer, amount_xlm } = req.body;
  if (!nft_contract || !token_id || !buyer || !amount_xlm) {
    return res.status(400).json({ error: "missing fields" });
  }
  await db.query(
    `INSERT INTO offers (nft_contract, token_id, buyer, amount_xlm) VALUES ($1,$2,$3,$4)`,
    [nft_contract, token_id, buyer, amount_xlm]
  );
  res.status(201).json({ ok: true });
});

const PORT = process.env.PORT ?? 4000;
app.listen(PORT, () => console.log(`Indexer API listening on :${PORT}`));

export default app;
