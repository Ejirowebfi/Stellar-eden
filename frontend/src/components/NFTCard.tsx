"use client";

import { useState } from "react";
import { useWallet } from "@/hooks/useWallet";
import { buyNft } from "@/lib/contract";

interface NFTCardProps {
  nftContractId: string;
  tokenId: number;
  name: string;
  imageUrl: string;
  priceXlm: number;
}

export function NFTCard({
  nftContractId,
  tokenId,
  name,
  imageUrl,
  priceXlm,
}: NFTCardProps) {
  const { publicKey, connected } = useWallet();
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "error">("idle");
  const [txHash, setTxHash] = useState<string | null>(null);

  async function handleBuy() {
    if (!publicKey) return;
    setStatus("pending");
    try {
      const result = await buyNft(publicKey, nftContractId, tokenId);
      setTxHash((result as any).hash ?? null);
      setStatus("success");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="rounded-2xl overflow-hidden bg-gray-900 border border-gray-800 hover:border-purple-500 transition">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageUrl} alt={name} className="w-full aspect-square object-cover" />
      <div className="p-4 space-y-3">
        <h3 className="text-white font-semibold truncate">{name}</h3>
        <p className="text-gray-400 text-sm">{priceXlm} XLM</p>

        {status === "success" && txHash && (
          <p className="text-green-400 text-xs break-all">
            Bought! Tx: {txHash}
          </p>
        )}
        {status === "error" && (
          <p className="text-red-400 text-xs">Transaction failed. Try again.</p>
        )}

        <button
          onClick={handleBuy}
          disabled={!connected || status === "pending"}
          className="w-full py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-sm font-medium transition"
        >
          {status === "pending" ? "Buying…" : "Buy Now"}
        </button>
      </div>
    </div>
  );
}
