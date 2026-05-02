//! Stellar Eden — NFT Collection / Launchpad Contract
//!
//! Manages minting phases (whitelist + public), token ownership,
//! and metadata URI storage. Follows a minimal SEP-41-compatible interface.

#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short,
    Address, Bytes, Env, Map, Symbol,
};

// ── Storage keys ────────────────────────────────────────────────────────────

const ADMIN: Symbol = symbol_short!("ADMIN");
const CONFIG: Symbol = symbol_short!("CONFIG");
const SUPPLY: Symbol = symbol_short!("SUPPLY");

#[contracttype]
#[derive(Clone)]
pub struct CollectionConfig {
    pub name: Bytes,
    pub symbol: Bytes,
    pub base_uri: Bytes,       // IPFS base URI, e.g. ipfs://Qm.../
    pub max_supply: u64,
    pub mint_price: i128,      // in stroops
    pub currency: Address,     // payment token
    pub creator: Address,
    pub royalty_bps: u32,
    pub whitelist_active: bool,
    pub public_active: bool,
}

#[contracttype]
pub struct OwnerKey(pub u64); // token_id → owner

#[contracttype]
pub struct MetaKey(pub u64);  // token_id → metadata URI override

// ── Contract ────────────────────────────────────────────────────────────────

#[contract]
pub struct CollectionContract;

#[contractimpl]
impl CollectionContract {
    pub fn initialize(env: Env, config: CollectionConfig) {
        if env.storage().instance().has(&ADMIN) {
            panic!("already initialized");
        }
        config.creator.require_auth();
        env.storage().instance().set(&ADMIN, &config.creator);
        env.storage().instance().set(&CONFIG, &config);
        env.storage().instance().set(&SUPPLY, &0u64);
    }

    // ── Minting ──────────────────────────────────────────────────────────

    /// Whitelist mint — caller must be on the whitelist map stored by admin.
    pub fn whitelist_mint(env: Env, minter: Address, proof: Map<Address, bool>) {
        minter.require_auth();
        let config: CollectionConfig = env.storage().instance().get(&CONFIG).unwrap();
        assert!(config.whitelist_active, "whitelist not active");
        assert!(proof.get(minter.clone()).unwrap_or(false), "not whitelisted");
        Self::do_mint(&env, &minter, &config);
    }

    /// Public mint — open to anyone when public sale is active.
    pub fn public_mint(env: Env, minter: Address) {
        minter.require_auth();
        let config: CollectionConfig = env.storage().instance().get(&CONFIG).unwrap();
        assert!(config.public_active, "public sale not active");
        Self::do_mint(&env, &minter, &config);
    }

    fn do_mint(env: &Env, minter: &Address, config: &CollectionConfig) {
        let mut supply: u64 = env.storage().instance().get(&SUPPLY).unwrap_or(0);
        assert!(supply < config.max_supply, "sold out");

        // Collect mint price
        if config.mint_price > 0 {
            let currency = soroban_sdk::token::TokenClient::new(env, &config.currency);
            currency.transfer(
                minter,
                &config.creator,
                &config.mint_price,
            );
        }

        supply += 1;
        env.storage().instance().set(&SUPPLY, &supply);
        env.storage().persistent().set(&OwnerKey(supply), minter);

        env.events().publish(
            (symbol_short!("minted"), minter.clone()),
            supply,
        );
    }

    // ── SEP-41-like interface ─────────────────────────────────────────────

    pub fn owner_of(env: Env, token_id: u64) -> Address {
        env.storage()
            .persistent()
            .get(&OwnerKey(token_id))
            .expect("token does not exist")
    }

    pub fn transfer(env: Env, from: Address, to: Address, token_id: u64) {
        from.require_auth();
        let owner: Address = env
            .storage()
            .persistent()
            .get(&OwnerKey(token_id))
            .expect("token does not exist");
        assert!(owner == from, "not owner");
        env.storage().persistent().set(&OwnerKey(token_id), &to);

        env.events().publish(
            (symbol_short!("transfer"), from),
            (to, token_id),
        );
    }

    pub fn token_uri(env: Env, token_id: u64) -> Bytes {
        // Check for per-token override first
        if let Some(uri) = env.storage().persistent().get::<_, Bytes>(&MetaKey(token_id)) {
            return uri;
        }
        let config: CollectionConfig = env.storage().instance().get(&CONFIG).unwrap();
        config.base_uri // caller appends token_id off-chain
    }

    pub fn total_supply(env: Env) -> u64 {
        env.storage().instance().get(&SUPPLY).unwrap_or(0)
    }

    // ── Admin ────────────────────────────────────────────────────────────

    pub fn set_phase(env: Env, whitelist: bool, public: bool) {
        let admin: Address = env.storage().instance().get(&ADMIN).unwrap();
        admin.require_auth();
        let mut config: CollectionConfig = env.storage().instance().get(&CONFIG).unwrap();
        config.whitelist_active = whitelist;
        config.public_active = public;
        env.storage().instance().set(&CONFIG, &config);
    }

    pub fn get_config(env: Env) -> CollectionConfig {
        env.storage().instance().get(&CONFIG).unwrap()
    }
}
