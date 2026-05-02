import { NextResponse } from "next/server";
import { Pool } from "pg";

const db = new Pool({ connectionString: process.env.DATABASE_URL });

export async function GET() {
  const { rows } = await db.query(`
    SELECT
      nft_contract,
      COUNT(*) FILTER (WHERE active) AS floor_listings,
      MIN(price) FILTER (WHERE active)  AS floor_price,
      SUM(price)                         AS volume,
      MAX(sold_at)                       AS last_sale
    FROM (
      SELECT nft_contract, price, TRUE AS active, NULL::timestamptz AS sold_at FROM listings WHERE active
      UNION ALL
      SELECT nft_contract, price, FALSE, sold_at FROM sales
    ) t
    GROUP BY nft_contract
    ORDER BY volume DESC NULLS LAST
    LIMIT 20
  `);

  return NextResponse.json(rows);
}
