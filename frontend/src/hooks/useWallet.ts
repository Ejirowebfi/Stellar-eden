/**
 * useWallet — Freighter wallet connection hook.
 * Supports Freighter; extend with Albedo/xBull via their respective APIs.
 */
"use client";

import { useState, useCallback } from "react";
import {
  isConnected,
  getPublicKey,
  signTransaction,
} from "@stellar/freighter-api";

export interface WalletState {
  publicKey: string | null;
  connected: boolean;
  connecting: boolean;
  error: string | null;
}

export function useWallet() {
  const [state, setState] = useState<WalletState>({
    publicKey: null,
    connected: false,
    connecting: false,
    error: null,
  });

  const connect = useCallback(async () => {
    setState((s) => ({ ...s, connecting: true, error: null }));
    try {
      const connected = await isConnected();
      if (!connected) throw new Error("Freighter extension not found");

      const publicKey = await getPublicKey();
      setState({ publicKey, connected: true, connecting: false, error: null });
    } catch (err) {
      setState((s) => ({
        ...s,
        connecting: false,
        error: (err as Error).message,
      }));
    }
  }, []);

  const disconnect = useCallback(() => {
    setState({ publicKey: null, connected: false, connecting: false, error: null });
  }, []);

  return { ...state, connect, disconnect, signTransaction };
}
