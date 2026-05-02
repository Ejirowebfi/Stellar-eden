"use client";

import { useWallet } from "@/hooks/useWallet";

export function WalletButton() {
  const { publicKey, connected, connecting, error, connect, disconnect } =
    useWallet();

  const short = (key: string) => `${key.slice(0, 4)}…${key.slice(-4)}`;

  return (
    <div className="flex items-center gap-3">
      {error && <span className="text-red-400 text-sm">{error}</span>}
      {connected && publicKey ? (
        <button
          onClick={disconnect}
          className="px-4 py-2 rounded-lg bg-purple-700 hover:bg-purple-600 text-white text-sm font-medium transition"
        >
          {short(publicKey)}
        </button>
      ) : (
        <button
          onClick={connect}
          disabled={connecting}
          className="px-4 py-2 rounded-lg bg-purple-500 hover:bg-purple-400 disabled:opacity-50 text-white text-sm font-medium transition"
        >
          {connecting ? "Connecting…" : "Connect Wallet"}
        </button>
      )}
    </div>
  );
}
