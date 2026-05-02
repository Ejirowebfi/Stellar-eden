import { NextResponse } from "next/server";
import { Pool } from "pg";

const db = new Pool({ connectionString: process.env.DATABASE_URL });

export async function POST(req: Request) {
  const { nft_contract, token_id, buyer, amount_xlm } = await req.json();
  if (!nft_contract || !token_id || !buyer || !amount_xlm) {
    return NextResponse.json({ error: "missing fields" }, { status: 400 });
  }

  await db.query(
    `INSERT INTO offers (nft_contract, token_id, buyer, amount_xlm)
     VALUES ($1, $2, $3, $4)`,
    [nft_contract, token_id, buyer, amount_xlm]
  );

  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const nft_contract = searchParams.get("collection");
  const token_id = searchParams.get("token_id");

  const { rows } = await db.query(
    `SELECT * FROM offers WHERE nft_contract = $1 AND token_id = $2 ORDER BY amount_xlm DESC`,
    [nft_contract, token_id]
  );
  return NextResponse.json(rows);
}
