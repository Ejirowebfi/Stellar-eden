import { WalletButton } from "@/components/WalletButton";
import { NFTCard } from "@/components/NFTCard";

// In production this data comes from the indexer API
const MOCK_LISTINGS = [
  {
    nftContractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
    tokenId: 1,
    name: "Eden Genesis #1",
    imageUrl: "https://picsum.photos/seed/eden1/400/400",
    priceXlm: 120,
  },
  {
    nftContractId: "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
    tokenId: 2,
    name: "Eden Genesis #2",
    imageUrl: "https://picsum.photos/seed/eden2/400/400",
    priceXlm: 95,
  },
];

export default function HomePage() {
  return (
    <main className="max-w-6xl mx-auto px-4 py-8 space-y-10">
      {/* Nav */}
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-purple-400">✦ Stellar Eden</h1>
        <WalletButton />
      </header>

      {/* Hero */}
      <section className="text-center space-y-3 py-12">
        <h2 className="text-5xl font-extrabold">Discover, Collect & Trade NFTs</h2>
        <p className="text-gray-400 text-lg">
          The premier NFT marketplace on Stellar — fast, cheap, and decentralized.
        </p>
      </section>

      {/* Listings */}
      <section>
        <h3 className="text-xl font-semibold mb-4">🔥 Trending Now</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {MOCK_LISTINGS.map((item) => (
            <NFTCard key={`${item.nftContractId}-${item.tokenId}`} {...item} />
          ))}
        </div>
      </section>
    </main>
  );
}
