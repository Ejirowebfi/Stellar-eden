//! Stellar Eden — Marketplace Contract
//!
//! Handles listing, buying, delisting NFTs, and enforcing creator royalties.
//! NFTs are represented as (contract_address, token_id) pairs.
//! Payment is in XLM (native) or any SEP-41 token (e.g. USDC).

#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short,
    token, Address, Env, Symbol,
};

// ── Storage keys ────────────────────────────────────────────────────────────

#[contracttype]
#[derive(Clone)]
pub struct ListingKey {
    pub nft_contract: Address,
    pub token_id: u64,
}

#[contracttype]
#[derive(Clone)]
pub struct Listing {
    pub seller: Address,
    pub price: i128,          // in stroops (XLM) or token base units
    pub currency: Address,    // token contract; use native wrapper for XLM
    pub royalty_bps: u32,     // basis points, e.g. 500 = 5%
    pub creator: Address,
}

const ADMIN: Symbol = symbol_short!("ADMIN");
const FEE_BPS: Symbol = symbol_short!("FEE_BPS"); // platform fee

// ── Contract ────────────────────────────────────────────────────────────────

#[contract]
pub struct MarketplaceContract;

#[contractimpl]
impl MarketplaceContract {
    // ── Admin ────────────────────────────────────────────────────────────

    /// One-time initializer. Sets admin and platform fee (basis points).
    pub fn initialize(env: Env, admin: Address, fee_bps: u32) {
        if env.storage().instance().has(&ADMIN) {
            panic!("already initialized");
        }
        env.storage().instance().set(&ADMIN, &admin);
        env.storage().instance().set(&FEE_BPS, &fee_bps);
    }

    pub fn set_fee(env: Env, fee_bps: u32) {
        Self::require_admin(&env);
        env.storage().instance().set(&FEE_BPS, &fee_bps);
    }

    // ── Listings ─────────────────────────────────────────────────────────

    /// Seller lists an NFT. The NFT must already be approved/transferred to
    /// this contract (custody model) or the contract verifies ownership
    /// on-chain before accepting the listing.
    pub fn list_nft(
        env: Env,
        seller: Address,
        nft_contract: Address,
        token_id: u64,
        price: i128,
        currency: Address,
        royalty_bps: u32,
        creator: Address,
    ) {
        seller.require_auth();

        assert!(price > 0, "price must be positive");
        assert!(royalty_bps <= 1000, "royalty capped at 10%");

        // Transfer NFT custody to marketplace contract
        let nft_client = token::TokenClient::new(&env, &nft_contract);
        nft_client.transfer(&seller, &env.current_contract_address(), &(token_id as i128));

        let key = ListingKey { nft_contract: nft_contract.clone(), token_id };
        let listing = Listing { seller, price, currency, royalty_bps, creator };
        env.storage().persistent().set(&key, &listing);

        env.events().publish(
            (symbol_short!("listed"), nft_contract),
            (token_id, price),
        );
    }

    /// Buyer purchases a listed NFT. Splits payment between seller, creator
    /// (royalty), and platform (fee).
    pub fn buy_nft(
        env: Env,
        buyer: Address,
        nft_contract: Address,
        token_id: u64,
    ) {
        buyer.require_auth();

        let key = ListingKey { nft_contract: nft_contract.clone(), token_id };
        let listing: Listing = env
            .storage()
            .persistent()
            .get(&key)
            .expect("listing not found");

        let fee_bps: u32 = env.storage().instance().get(&FEE_BPS).unwrap_or(250);
        let platform_fee = listing.price * fee_bps as i128 / 10_000;
        let royalty = listing.price * listing.royalty_bps as i128 / 10_000;
        let seller_proceeds = listing.price - platform_fee - royalty;

        let currency = token::TokenClient::new(&env, &listing.currency);

        // Collect full price from buyer
        currency.transfer(&buyer, &env.current_contract_address(), &listing.price);

        // Distribute proceeds
        let admin: Address = env.storage().instance().get(&ADMIN).unwrap();
        if platform_fee > 0 {
            currency.transfer(&env.current_contract_address(), &admin, &platform_fee);
        }
        if royalty > 0 {
            currency.transfer(&env.current_contract_address(), &listing.creator, &royalty);
        }
        currency.transfer(&env.current_contract_address(), &listing.seller, &seller_proceeds);

        // Transfer NFT to buyer
        let nft_client = token::TokenClient::new(&env, &nft_contract);
        nft_client.transfer(&env.current_contract_address(), &buyer, &(token_id as i128));

        env.storage().persistent().remove(&key);

        env.events().publish(
            (symbol_short!("sold"), nft_contract),
            (token_id, buyer, listing.price),
        );
    }

    /// Seller removes their listing and reclaims the NFT.
    pub fn delist_nft(env: Env, seller: Address, nft_contract: Address, token_id: u64) {
        seller.require_auth();

        let key = ListingKey { nft_contract: nft_contract.clone(), token_id };
        let listing: Listing = env
            .storage()
            .persistent()
            .get(&key)
            .expect("listing not found");

        assert!(listing.seller == seller, "not the seller");

        // Return NFT to seller
        let nft_client = token::TokenClient::new(&env, &nft_contract);
        nft_client.transfer(&env.current_contract_address(), &seller, &(token_id as i128));

        env.storage().persistent().remove(&key);

        env.events().publish(
            (symbol_short!("delisted"), nft_contract),
            token_id,
        );
    }

    /// Read a listing without mutating state.
    pub fn get_listing(env: Env, nft_contract: Address, token_id: u64) -> Option<Listing> {
        let key = ListingKey { nft_contract, token_id };
        env.storage().persistent().get(&key)
    }

    // ── Helpers ──────────────────────────────────────────────────────────

    fn require_admin(env: &Env) {
        let admin: Address = env.storage().instance().get(&ADMIN).expect("not initialized");
        admin.require_auth();
    }
}

// ── Tests ────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::{testutils::Address as _, Env};

    #[test]
    fn test_initialize() {
        let env = Env::default();
        let contract_id = env.register_contract(None, MarketplaceContract);
        let client = MarketplaceContractClient::new(&env, &contract_id);

        let admin = Address::generate(&env);
        client.initialize(&admin, &250);

        // Double-init should panic
        let result = std::panic::catch_unwind(|| client.initialize(&admin, &250));
        assert!(result.is_err());
    }
}
