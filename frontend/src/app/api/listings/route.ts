import { NextResponse } from "next/server";
import { Pool } from "pg";

const db = new Pool({ connectionString: process.env.DATABASE_URL });

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const collection = searchParams.get("collection");

  const { rows } = await db.query(
    `SELECT nft_contract, token_id, seller, price, currency, listed_at
     FROM listings
     WHERE active = TRUE
     ${collection ? "AND nft_contract = $1" : ""}
     ORDER BY listed_at DESC
     LIMIT 50`,
    collection ? [collection] : []
  );

  return NextResponse.json(rows);
}
