//! Savings pool: savers put test money into one shared pool and hold shares of it.
//!
//! A saver pays test money in and receives shares at the pool's value at that
//! moment. They hand shares back and receive test money at the value then. The
//! owner adds a reward: test money paid into the pool with no new shares, so
//! every share is worth more. That is the whole lesson: a saver's number of
//! shares stays the same, and what one share is worth grows.
//!
//! Built on OpenZeppelin's vault (`stellar-tokens`, `vault`), the building block
//! of savings products on Stellar. The vault keeps the shares, does every
//! conversion between test money and shares, and keeps two guards this
//! contract leaves as they are:
//!
//! - Every conversion rounds down, in the pool's favour: a saver never receives
//!   more shares, or more test money, than the exact sum gives.
//! - The first saver is protected: the vault counts a few shares that nobody
//!   holds (`SHARE_EXTRA_DIGITS`), so test money sent to a new or nearly empty
//!   pool cannot round a later saver's shares away.
//!
//! In every call the wallet that signs is both the payer and the receiver: no
//! call moves a saver's shares or money for anyone else, and none needs a
//! second signature.
//!
//! Three things follow from this design, and a person who changes it should
//! know them:
//!
//! - Nothing here depends on time. A reward is split by shares at the moment
//!   it arrives, so a wallet that puts in just before a reward gets its part
//!   by size, like a saver who waited a year.
//! - The share units that nobody holds take their part of every reward, and
//!   no call can move that part out again. So a reward is refused while the
//!   savers hold less than one whole share in all: from there up, that part
//!   is at most a ten-millionth of the reward.
//! - What rounding leaves, and test money sent straight to the pool's address
//!   while nobody holds a share, stays in the pool and belongs to no saver.
//!   It sets the value that the next shares start at.
#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token::TokenClient, Address, Env, String,
};
use stellar_access::ownable::{self, OwnableError};
use stellar_macros::only_owner;
use stellar_tokens::{
    fungible::{Base, FungibleStorageKey},
    vault::Vault,
};

#[cfg(test)]
mod test;

/// One day of ledgers, at five seconds each (OpenZeppelin's count).
const DAY_IN_LEDGERS: u32 = 17_280;
/// How long a record stays alive after a change: 30 days.
const KEEP_ALIVE: u32 = 30 * DAY_IN_LEDGERS;
/// A change tops that lifetime up once 29 days or fewer are left.
const KEEP_ALIVE_BELOW: u32 = KEEP_ALIVE - DAY_IN_LEDGERS;
/// The vault's guard for the first saver. A share has this many more decimals
/// than the test money, and the vault counts 1,000,000 share units that nobody
/// holds. So test money sent to a nearly empty pool is shared with those
/// units, and it cannot round a later saver's shares down to nothing.
const SHARE_EXTRA_DIGITS: u32 = 6;
/// The longest share name, in bytes.
const SHARE_NAME_MOST: u32 = 32;
/// The longest short name of a share, in bytes.
const SHARE_SYMBOL_MOST: u32 = 12;

/// Every refusal of this contract's own, numbered from 900 so that none reads
/// as the test money's (1 to 15) or OpenZeppelin's (100 and up).
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// An amount of test money, or a number of shares, of zero or less.
    AmountNotPositive = 900,
    /// The wallet holds less test money than it wants to pay in.
    NotEnoughTestMoney = 901,
    /// The amount is too small to make even one share unit at the pool's value now.
    TooSmallForAShare = 902,
    /// The saver holds fewer shares than they want to hand back.
    NotEnoughShares = 903,
    /// The shares are worth less than the smallest unit of test money now.
    TooSmallToPay = 904,
    /// The savers hold less than one whole share in all, so most of a reward would reach no saver.
    LessThanOneShare = 905,
    /// The share's name given at publish is empty or longer than 32 bytes.
    ShareNameLength = 906,
    /// The share's short name given at publish is empty or longer than 12 bytes.
    ShareSymbolLength = 907,
}

// This contract stores no record of its own. OpenZeppelin keeps the owner
// (`Owner`), the test money's contract (`AssetAddress`), the guard for the
// first saver (`VirtualDecimalsOffset`), the share's names (`Meta`), every
// saver's shares (`Balance`) and the shares in all (`TotalSupply`). A record
// added here must carry the app's own word, such as `PoolRewards`, and never
// share one of those names (`docs/stellar/contracts.md` lists them all).

/// The pool's facts, as `pool_info` answers them.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolInfo {
    /// The owner's wallet: the only one that adds a reward.
    pub owner: Address,
    /// The test money's contract: the money this pool holds.
    pub money_contract: Address,
    /// The share's name.
    pub share_name: String,
    /// The share's short name.
    pub share_symbol: String,
    /// How many decimals a share has: one whole share is 10 to this power share units.
    pub share_decimals: u32,
    /// What one whole share is worth now, in the test money's smallest units.
    pub one_share_worth: i128,
    /// The test money the pool holds, in its smallest units.
    pub money: i128,
    /// The share units that savers hold in all.
    pub shares: i128,
}

/// One saver's place in the pool, as `saver_info` answers it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SaverInfo {
    /// The share units this saver holds.
    pub shares: i128,
    /// What the pool pays for all of them now, in the test money's smallest units.
    pub worth: i128,
}

#[contract]
pub struct Pool;

#[contractimpl]
impl Pool {
    /// Runs once, when the contract is published: checks and stores the owner, the test money's contract and the share's name and short name.
    pub fn __constructor(e: &Env, owner: Address, money_contract: Address, share_name: String, share_symbol: String) {
        if share_name.len() == 0 || share_name.len() > SHARE_NAME_MOST {
            panic_with_error!(e, Error::ShareNameLength);
        }
        if share_symbol.len() == 0 || share_symbol.len() > SHARE_SYMBOL_MOST {
            panic_with_error!(e, Error::ShareSymbolLength);
        }
        ownable::set_owner(e, &owner);
        Vault::set_asset(e, money_contract);
        Vault::set_decimals_offset(e, SHARE_EXTRA_DIGITS);
        // The vault works out a share's decimals from the test money's own, so the 0 stored here is never read.
        Base::set_metadata(e, 0, share_name, share_symbol);
        e.storage().instance().extend_ttl(KEEP_ALIVE_BELOW, KEEP_ALIVE);
    }

    /// The saver only, signing this call: pays `amount` of test money into the pool and receives shares at the pool's value now. Answers the share units received.
    pub fn put_in(e: &Env, saver: Address, amount: i128) -> Result<i128, Error> {
        if amount <= 0 {
            return Err(Error::AmountNotPositive);
        }
        if money(e).balance(&saver) < amount {
            return Err(Error::NotEnoughTestMoney);
        }
        if Vault::preview_deposit(e, amount) == 0 {
            return Err(Error::TooSmallForAShare);
        }
        // The vault asks the saver to sign, takes the test money and makes the shares.
        let shares = Vault::deposit(e, amount, saver.clone(), saver.clone(), saver.clone());
        keep_alive(e, &saver);
        Ok(shares)
    }

    /// The saver only, signing this call: hands back `shares` share units and receives test money at the pool's value now. Answers the test money paid.
    pub fn take_out(e: &Env, saver: Address, shares: i128) -> Result<i128, Error> {
        if shares <= 0 {
            return Err(Error::AmountNotPositive);
        }
        if shares > Base::balance(e, &saver) {
            return Err(Error::NotEnoughShares);
        }
        if Vault::preview_redeem(e, shares) == 0 {
            return Err(Error::TooSmallToPay);
        }
        // The vault asks the saver to sign, removes the shares and pays the test money.
        let amount = Vault::redeem(e, shares, saver.clone(), saver.clone(), saver.clone());
        keep_alive(e, &saver);
        Ok(amount)
    }

    /// Owner only: pays `amount` of the owner's test money into the pool with no new shares, so every share is worth more.
    #[only_owner]
    pub fn add_reward(e: &Env, amount: i128) -> Result<(), Error> {
        if amount <= 0 {
            return Err(Error::AmountNotPositive);
        }
        // A reward is split between the savers' share units and the 1,000,000 that the vault counts for nobody.
        // With one whole share or more held, all but a ten-millionth reaches the savers. Below that, most of it would not.
        if Base::total_supply(e) < whole_share(Vault::decimals(e)) {
            return Err(Error::LessThanOneShare);
        }
        let owner = owner(e);
        let money = money(e);
        if money.balance(&owner) < amount {
            return Err(Error::NotEnoughTestMoney);
        }
        money.transfer(&owner, &e.current_contract_address(), &amount);
        e.storage().instance().extend_ttl(KEEP_ALIVE_BELOW, KEEP_ALIVE);
        Ok(())
    }

    /// Anyone: the pool's facts in one answer: its owner, its money, its shares and what one share is worth now.
    pub fn pool_info(e: &Env) -> PoolInfo {
        let share_decimals = Vault::decimals(e);
        PoolInfo {
            owner: owner(e),
            money_contract: Vault::query_asset(e),
            share_name: Base::name(e),
            share_symbol: Base::symbol(e),
            share_decimals,
            one_share_worth: Vault::convert_to_assets(e, whole_share(share_decimals)),
            money: Vault::total_assets(e),
            shares: Base::total_supply(e),
        }
    }

    /// Anyone: how many share units `saver` holds, and the test money the pool pays for all of them now.
    pub fn saver_info(e: &Env, saver: Address) -> SaverInfo {
        let shares = Base::balance(e, &saver);
        SaverInfo { shares, worth: Vault::preview_redeem(e, shares) }
    }
}

/// The share units in one whole share: 10 to the power of the share's decimals.
fn whole_share(share_decimals: u32) -> i128 {
    10_i128.pow(share_decimals)
}

/// The owner's wallet, stored when the contract is published.
fn owner(e: &Env) -> Address {
    ownable::get_owner(e).unwrap_or_else(|| panic_with_error!(e, OwnableError::OwnerNotSet))
}

/// The test money's contract, ready to ask for a balance or a payment.
fn money(e: &Env) -> TokenClient<'_> {
    TokenClient::new(e, &Vault::query_asset(e))
}

/// Tops up the pool's own record and `saver`'s share record to 30 days.
fn keep_alive(e: &Env, saver: &Address) {
    e.storage().instance().extend_ttl(KEEP_ALIVE_BELOW, KEEP_ALIVE);
    let share_record = FungibleStorageKey::Balance(saver.clone());
    if e.storage().persistent().has(&share_record) {
        e.storage().persistent().extend_ttl(&share_record, KEEP_ALIVE_BELOW, KEEP_ALIVE);
    }
}
