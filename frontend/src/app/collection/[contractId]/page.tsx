import { NFTCard } from "@/components/NFTCard";
import { ListingModal } from "@/components/ListingModal";

interface Listing {
  nft_contract: string;
  token_id: number;
  price: number;
}

async function getListings(contractId: string): Promise<Listing[]> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const res = await fetch(`${base}/api/listings?collection=${contractId}`, {
    next: { revalidate: 30 },
  });
  if (!res.ok) return [];
  return res.json();
}

export default async function CollectionPage({
  params,
}: {
  params: { contractId: string };
}) {
  const listings = await getListings(params.contractId);

  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-white truncate">
        Collection <span className="text-purple-400">{params.contractId.slice(0, 8)}…</span>
      </h1>

      <p className="text-gray-400 text-sm">
        {listings.length} active listing{listings.length !== 1 ? "s" : ""}
      </p>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {listings.map((l) => (
          <NFTCard
            key={l.token_id}
            nftContractId={l.nft_contract}
            tokenId={l.token_id}
            name={`#${l.token_id}`}
            imageUrl={`https://picsum.photos/seed/${l.nft_contract}${l.token_id}/400/400`}
            priceXlm={l.price / 1e7}
          />
        ))}
        {listings.length === 0 && (
          <p className="col-span-full text-gray-500 text-center py-16">
            No active listings.
          </p>
        )}
      </div>

      {/* Floating list-your-NFT button */}
      <ListingModal contractId={params.contractId} />
    </main>
  );
}
