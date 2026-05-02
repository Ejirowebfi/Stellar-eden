/**
 * contract.ts — Soroban contract call helpers.
 * Builds, simulates, and submits transactions to the Stellar RPC.
 */
import {
  Contract,
  Networks,
  SorobanRpc,
  TransactionBuilder,
  BASE_FEE,
  nativeToScVal,
  Address,
  xdr,
} from "@stellar/stellar-sdk";
import { signTransaction } from "@stellar/freighter-api";

const RPC_URL =
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE =
  process.env.NEXT_PUBLIC_NETWORK_PASSPHRASE ?? Networks.TESTNET;
const MARKETPLACE_CONTRACT_ID =
  process.env.NEXT_PUBLIC_MARKETPLACE_CONTRACT_ID ?? "";

const server = new SorobanRpc.Server(RPC_URL);

/** Generic helper: build → simulate → sign → submit */
async function invokeContract(
  callerPublicKey: string,
  contractId: string,
  method: string,
  args: xdr.ScVal[]
): Promise<SorobanRpc.Api.GetTransactionResponse> {
  const account = await server.getAccount(callerPublicKey);

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      new Contract(contractId).call(method, ...args)
    )
    .setTimeout(30)
    .build();

  // Simulate to get resource footprint
  const simResult = await server.simulateTransaction(tx);
  if (SorobanRpc.Api.isSimulationError(simResult)) {
    throw new Error(`Simulation failed: ${simResult.error}`);
  }

  const preparedTx = SorobanRpc.assembleTransaction(tx, simResult).build();
  const txXdr = preparedTx.toXDR();

  // Sign with Freighter
  const signedXdr = await signTransaction(txXdr, {
    networkPassphrase: NETWORK_PASSPHRASE,
  });

  const submitted = await server.sendTransaction(
    TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE)
  );

  // Poll for confirmation
  let response = await server.getTransaction(submitted.hash);
  while (response.status === SorobanRpc.Api.GetTransactionStatus.NOT_FOUND) {
    await new Promise((r) => setTimeout(r, 1000));
    response = await server.getTransaction(submitted.hash);
  }

  if (response.status === SorobanRpc.Api.GetTransactionStatus.FAILED) {
    throw new Error("Transaction failed on-chain");
  }

  return response;
}

// ── Marketplace actions ──────────────────────────────────────────────────────

export async function buyNft(
  buyerPublicKey: string,
  nftContractId: string,
  tokenId: number
) {
  return invokeContract(
    buyerPublicKey,
    MARKETPLACE_CONTRACT_ID,
    "buy_nft",
    [
      new Address(buyerPublicKey).toScVal(),
      new Address(nftContractId).toScVal(),
      nativeToScVal(tokenId, { type: "u64" }),
    ]
  );
}

export async function listNft(
  sellerPublicKey: string,
  nftContractId: string,
  tokenId: number,
  priceStroops: bigint,
  currencyContractId: string,
  royaltyBps: number,
  creatorPublicKey: string
) {
  return invokeContract(
    sellerPublicKey,
    MARKETPLACE_CONTRACT_ID,
    "list_nft",
    [
      new Address(sellerPublicKey).toScVal(),
      new Address(nftContractId).toScVal(),
      nativeToScVal(tokenId, { type: "u64" }),
      nativeToScVal(priceStroops, { type: "i128" }),
      new Address(currencyContractId).toScVal(),
      nativeToScVal(royaltyBps, { type: "u32" }),
      new Address(creatorPublicKey).toScVal(),
    ]
  );
}

export async function delistNft(
  sellerPublicKey: string,
  nftContractId: string,
  tokenId: number
) {
  return invokeContract(
    sellerPublicKey,
    MARKETPLACE_CONTRACT_ID,
    "delist_nft",
    [
      new Address(sellerPublicKey).toScVal(),
      new Address(nftContractId).toScVal(),
      nativeToScVal(tokenId, { type: "u64" }),
    ]
  );
}
