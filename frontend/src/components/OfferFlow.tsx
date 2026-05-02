"use client";

/**
 * OfferFlow — lets a buyer submit an off-chain offer on any NFT.
 * Offers are stored in the indexer DB and surfaced to the owner.
 * On-chain settlement happens when the owner accepts (future work).
 */

import { useState } from "react";
import { useWallet } from "@/hooks/useWallet";

interface Props {
  nftContractId: string;
  tokenId: number;
}

export function OfferFlow({ nftContractId, tokenId }: Props) {
  const { publicKey, connected } = useWallet();
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "done" | "error">("idle");

  async function submitOffer() {
    if (!publicKey || !amount) return;
    setStatus("pending");
    try {
      const res = await fetch("/api/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nft_contract: nftContractId,
          token_id: tokenId,
          buyer: publicKey,
          amount_xlm: parseFloat(amount),
        }),
      });
      if (!res.ok) throw new Error("server error");
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  if (!connected) return null;

  return (
    <div className="space-y-2">
      <input
        type="number"
        placeholder="Offer amount (XLM)"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="w-full px-3 py-2 rounded-lg bg-gray-800 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
      />
      {status === "done" && <p className="text-green-400 text-xs">Offer submitted!</p>}
      {status === "error" && <p className="text-red-400 text-xs">Failed to submit offer.</p>}
      <button
        onClick={submitOffer}
        disabled={status === "pending" || !amount}
        className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-sm font-medium transition"
      >
        {status === "pending" ? "Submitting…" : "Make Offer"}
      </button>
    </div>
  );
}
