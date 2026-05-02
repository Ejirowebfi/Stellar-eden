"use client";

import { useState } from "react";
import { useWallet } from "@/hooks/useWallet";
import { listNft } from "@/lib/contract";

export function ListingModal({ contractId }: { contractId: string }) {
  const { publicKey, connected } = useWallet();
  const [open, setOpen] = useState(false);
  const [tokenId, setTokenId] = useState("");
  const [price, setPrice] = useState("");
  const [status, setStatus] = useState<"idle" | "pending" | "done" | "error">("idle");

  async function handleList() {
    if (!publicKey || !tokenId || !price) return;
    setStatus("pending");
    try {
      const xlmContractId = process.env.NEXT_PUBLIC_XLM_CONTRACT_ID ?? "";
      await listNft(
        publicKey,
        contractId,
        parseInt(tokenId),
        BigInt(Math.round(parseFloat(price) * 1e7)),
        xlmContractId,
        500,   // 5% royalty — creator address would come from collection metadata
        publicKey
      );
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  if (!connected) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 px-5 py-3 rounded-full bg-purple-600 hover:bg-purple-500 text-white font-semibold shadow-lg transition"
      >
        + List NFT
      </button>

      {open && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
          <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-sm space-y-4">
            <h2 className="text-lg font-bold">List an NFT</h2>

            <input
              type="number"
              placeholder="Token ID"
              value={tokenId}
              onChange={(e) => setTokenId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-gray-800 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />
            <input
              type="number"
              placeholder="Price (XLM)"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-gray-800 text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500"
            />

            {status === "done" && <p className="text-green-400 text-sm">Listed successfully!</p>}
            {status === "error" && <p className="text-red-400 text-sm">Transaction failed.</p>}

            <div className="flex gap-3">
              <button
                onClick={handleList}
                disabled={status === "pending"}
                className="flex-1 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-medium transition"
              >
                {status === "pending" ? "Listing…" : "Confirm"}
              </button>
              <button
                onClick={() => { setOpen(false); setStatus("idle"); }}
                className="flex-1 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-white font-medium transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
