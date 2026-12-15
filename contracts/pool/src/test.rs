//! Tests for the savings pool, in the order a person meets it: publishing,
//! putting test money in, taking it out, the owner's reward and when the pool
//! takes one, the two guards the vault keeps (rounding down, and the
//! protection of the first saver), test money that adds up, an emptied pool,
//! time, and how long the records stay alive.
//!
//! A registered asset contract stands in for the test money. It has 7
//! decimals, as test XLM has, so a share has 13.
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, EnvTestConfig, Ledger as _, MockAuth, MockAuthInvoke,
    },
    token::StellarAssetClient,
    IntoVal,
};

/// The smallest units in one whole test XLM.
const XLM: i128 = 10_000_000;
/// The share units in one whole share: a share has 13 decimals.
const SHARE: i128 = 10_000_000_000_000;
/// The share units that the smallest unit of test money makes in a new pool.
const UNITS: i128 = 1_000_000;
/// 30 days of ledgers, at five seconds each: how long a record lives after a change.
const THIRTY_DAYS: u32 = 30 * 17_280;
const TWO_DAYS: u32 = 2 * 17_280;

/// The inputs of one call, as a signature names them.
type Args = soroban_sdk::Vec<soroban_sdk::Val>;

/// A test environment that writes no snapshot files.
fn new_env() -> Env {
    Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    })
}

/// A published pool on a stand-in for the test money, every signature mocked
/// unless a test says otherwise.
struct Scene {
    e: Env,
    id: Address,
    pool: PoolClient<'static>,
    money: Address,
    owner: Address,
}

impl Scene {
    fn new() -> Scene {
        Scene::named("Pool share", "POOL")
    }

    /// A pool whose share has this name and short name.
    fn named(name: &str, symbol: &str) -> Scene {
        let e = new_env();
        let owner = Address::generate(&e);
        let money = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
        // Registered first: a constructor that asked for a signature fails here, as at publish.
        let id = e.register(
            Pool,
            PoolArgs::__constructor(&owner, &money, &String::from_str(&e, name), &String::from_str(&e, symbol)),
        );
        e.mock_all_auths();
        let pool = PoolClient::new(&e, &id);
        Scene { e, id, pool, money, owner }
    }

    /// Gives `who` this much test money, in its smallest units.
    fn fund(&self, who: &Address, units: i128) {
        StellarAssetClient::new(&self.e, &self.money).mint(who, &units);
    }

    /// A new wallet with this much test money.
    fn wallet(&self, units: i128) -> Address {
        let who = Address::generate(&self.e);
        if units > 0 {
            self.fund(&who, units);
        }
        who
    }

    fn balance(&self, who: &Address) -> i128 {
        TokenClient::new(&self.e, &self.money).balance(who)
    }

    /// A plain payment straight to the pool's address, outside the pool's own calls.
    fn send_to_pool(&self, from: &Address, units: i128) {
        TokenClient::new(&self.e, &self.money).transfer(from, &self.id, &units);
    }

    fn shares(&self, who: &Address) -> i128 {
        self.pool.saver_info(who).shares
    }

    fn worth(&self, who: &Address) -> i128 {
        self.pool.saver_info(who).worth
    }

    fn pool_record_ttl(&self) -> u32 {
        self.e.as_contract(&self.id, || self.e.storage().instance().get_ttl())
    }

    fn share_record_ttl(&self, who: &Address) -> u32 {
        let key = FungibleStorageKey::Balance(who.clone());
        self.e.as_contract(&self.id, || self.e.storage().persistent().get_ttl(&key))
    }

    /// Whether `call` goes through when `who` alone signs the pool's call
    /// `fn_name` with `args`, and one payment of test money to the pool beneath
    /// it when `payment` is given.
    fn goes_through_signed_by(
        &self,
        who: &Address,
        fn_name: &str,
        args: &Args,
        payment: Option<i128>,
        call: impl Fn(&PoolClient) -> bool,
    ) -> bool {
        let transfer = payment.map(|units| MockAuthInvoke {
            contract: &self.money,
            fn_name: "transfer",
            args: (who, &self.id, units).into_val(&self.e),
            sub_invokes: &[],
        });
        let signature = MockAuth {
            address: who,
            invoke: &MockAuthInvoke { contract: &self.id, fn_name, args: args.clone(), sub_invokes: transfer.as_slice() },
        };
        call(&self.pool.mock_auths(&[signature]))
    }
}

// ----------------------------------------------------------------- publishing

#[test]
fn publishing_asks_nobody_to_sign_and_stores_the_four_values() {
    let e = new_env();
    let owner = Address::generate(&e);
    let money = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
    let name = String::from_str(&e, "Pool share");
    let symbol = String::from_str(&e, "POOL");
    // Nothing is mocked: a constructor that asked for a signature would fail here, as at publish.
    let id = e.register(Pool, PoolArgs::__constructor(&owner, &money, &name, &symbol));
    let pool = PoolClient::new(&e, &id);
    assert_eq!(
        pool.pool_info(),
        PoolInfo {
            owner,
            money_contract: money,
            share_name: name,
            share_symbol: symbol,
            // The test money's 7 decimals and the 6 more of the guard for the first saver.
            share_decimals: 13,
            // A new pool: one share is worth one whole test XLM.
            one_share_worth: XLM,
            money: 0,
            shares: 0,
        }
    );
    assert_eq!(e.as_contract(&id, || e.storage().instance().get_ttl()), THIRTY_DAYS);
}

#[test]
fn a_share_name_of_1_to_32_bytes_and_a_short_name_of_1_to_12_bytes_are_accepted() {
    let longest_name = "n".repeat(32);
    let longest_symbol = "S".repeat(12);
    // Turkish letters outside the English alphabet take 2 bytes each: 16 of them are 32 bytes.
    let turkish = "ı".repeat(16);
    for (name, symbol) in [
        ("n", "S"),
        (longest_name.as_str(), longest_symbol.as_str()),
        ("Birikim Havuzu payı", "HAVUZ"),
        (turkish.as_str(), "ŞŞŞŞŞŞ"),
    ] {
        let s = Scene::named(name, symbol);
        let info = s.pool.pool_info();
        assert_eq!(info.share_name, String::from_str(&s.e, name));
        assert_eq!(info.share_symbol, String::from_str(&s.e, symbol));
    }
}

#[test]
#[should_panic(expected = "Error(Contract, #906)")]
fn an_empty_share_name_is_refused() {
    Scene::named("", "POOL");
}

#[test]
#[should_panic(expected = "Error(Contract, #906)")]
fn a_share_name_of_33_bytes_is_refused() {
    Scene::named(&"n".repeat(33), "POOL");
}

#[test]
#[should_panic(expected = "Error(Contract, #907)")]
fn an_empty_short_name_is_refused() {
    Scene::named("Pool share", "");
}

#[test]
#[should_panic(expected = "Error(Contract, #907)")]
fn a_short_name_of_13_bytes_is_refused() {
    Scene::named("Pool share", &"S".repeat(13));
}

// ----------------------------------------------------------------- putting in

#[test]
fn a_saver_puts_in_test_money_and_receives_one_share_for_each_whole_test_xlm_in_a_new_pool() {
    let s = Scene::new();
    let ada = s.wallet(25 * XLM);
    assert_eq!(s.pool.put_in(&ada, &(10 * XLM)), 10 * SHARE);
    assert_eq!(s.balance(&ada), 15 * XLM);
    assert_eq!(s.balance(&s.id), 10 * XLM, "the pool holds what she paid");
    assert_eq!(s.pool.saver_info(&ada), SaverInfo { shares: 10 * SHARE, worth: 10 * XLM });
    let info = s.pool.pool_info();
    assert_eq!((info.money, info.shares, info.one_share_worth), (10 * XLM, 10 * SHARE, XLM));
    // A second put-in adds to the same shares.
    assert_eq!(s.pool.put_in(&ada, &(5 * XLM)), 5 * SHARE);
    assert_eq!(s.pool.saver_info(&ada), SaverInfo { shares: 15 * SHARE, worth: 15 * XLM });
}

#[test]
fn the_smallest_put_in_is_one_unit_of_test_money_and_zero_or_less_is_refused() {
    let s = Scene::new();
    let ada = s.wallet(XLM);
    assert_eq!(s.pool.try_put_in(&ada, &0), Err(Ok(Error::AmountNotPositive)));
    assert_eq!(s.pool.try_put_in(&ada, &-1), Err(Ok(Error::AmountNotPositive)));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (XLM, 0), "a refusal moves nothing");
    assert_eq!(s.pool.put_in(&ada, &1), UNITS);
    assert_eq!(s.pool.saver_info(&ada), SaverInfo { shares: UNITS, worth: 1 });
    assert_eq!(s.balance(&ada), XLM - 1);
}

#[test]
fn a_put_in_of_exactly_what_the_wallet_holds_is_accepted_and_one_unit_more_is_refused() {
    let s = Scene::new();
    let ada = s.wallet(7 * XLM);
    assert_eq!(s.pool.try_put_in(&ada, &(7 * XLM + 1)), Err(Ok(Error::NotEnoughTestMoney)));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (7 * XLM, 0), "a refusal moves nothing");
    assert_eq!(s.pool.put_in(&ada, &(7 * XLM)), 7 * SHARE);
    assert_eq!(s.balance(&ada), 0);
    // One unit less than a wallet holds leaves that unit in the wallet.
    let bo = s.wallet(7 * XLM);
    s.pool.put_in(&bo, &(7 * XLM - 1));
    assert_eq!(s.balance(&bo), 1);
    // A wallet with no test money at all.
    assert_eq!(s.pool.try_put_in(&s.wallet(0), &1), Err(Ok(Error::NotEnoughTestMoney)));
}

#[test]
fn only_the_saver_puts_in_and_their_one_signature_covers_the_call_and_its_payment() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    let stranger = s.wallet(10 * XLM);
    let args: Args = (&ada, 4 * XLM).into_val(&s.e);
    let put_in = |pool: &PoolClient| pool.try_put_in(&ada, &(4 * XLM)).is_ok();
    // Nobody signed.
    s.e.set_auths(&[]);
    assert!(!put_in(&s.pool));
    // A stranger signed a call that names Ada as the saver.
    assert!(!s.goes_through_signed_by(&stranger, "put_in", &args, Some(4 * XLM), put_in));
    // Ada signed the call, but not the payment beneath it.
    assert!(!s.goes_through_signed_by(&ada, "put_in", &args, None, put_in));
    assert_eq!((s.balance(&ada), s.balance(&stranger), s.shares(&ada)), (10 * XLM, 10 * XLM, 0));
    // Ada signs once, for the call and the payment beneath it: no second signature is needed.
    assert!(s.goes_through_signed_by(&ada, "put_in", &args, Some(4 * XLM), put_in));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (6 * XLM, 4 * SHARE));
}

// ----------------------------------------------------------------- taking out

#[test]
fn a_saver_hands_shares_back_and_receives_test_money_at_the_pools_value() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    s.pool.put_in(&ada, &(10 * XLM));
    // Half of her shares pay half of the pool.
    assert_eq!(s.pool.take_out(&ada, &(5 * SHARE)), 5 * XLM);
    assert_eq!(s.balance(&ada), 5 * XLM);
    assert_eq!(s.pool.saver_info(&ada), SaverInfo { shares: 5 * SHARE, worth: 5 * XLM });
    // The rest pays the rest: she has exactly what she started with.
    assert_eq!(s.pool.take_out(&ada, &(5 * SHARE)), 5 * XLM);
    assert_eq!(s.balance(&ada), 10 * XLM);
    let info = s.pool.pool_info();
    assert_eq!((info.money, info.shares, s.balance(&s.id)), (0, 0, 0));
}

#[test]
fn a_saver_takes_out_exactly_their_shares_and_one_share_unit_more_is_refused() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    let bo = s.wallet(10 * XLM);
    s.pool.put_in(&ada, &(10 * XLM));
    s.pool.put_in(&bo, &(10 * XLM));
    assert_eq!(s.pool.try_take_out(&ada, &0), Err(Ok(Error::AmountNotPositive)));
    assert_eq!(s.pool.try_take_out(&ada, &-1), Err(Ok(Error::AmountNotPositive)));
    assert_eq!(s.pool.try_take_out(&ada, &(10 * SHARE + 1)), Err(Ok(Error::NotEnoughShares)));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (0, 10 * SHARE), "a refusal moves nothing");
    assert_eq!(s.pool.take_out(&ada, &(10 * SHARE)), 10 * XLM);
    // One share unit fewer than Bo holds is worth less than a unit of test money: the sum rounds down.
    assert_eq!(s.pool.take_out(&bo, &(10 * SHARE - 1)), 10 * XLM - 1);
    assert_eq!(s.shares(&bo), 1);
    // A wallet that never saved holds no shares.
    assert_eq!(s.pool.try_take_out(&s.wallet(XLM), &1), Err(Ok(Error::NotEnoughShares)));
}

#[test]
fn shares_worth_less_than_the_smallest_unit_of_test_money_are_refused() {
    let s = Scene::new();
    let ada = s.wallet(XLM);
    s.pool.put_in(&ada, &10);
    assert_eq!(s.shares(&ada), 10 * UNITS);
    // One share unit short of a unit of test money would pay nothing for the shares.
    assert_eq!(s.pool.try_take_out(&ada, &(UNITS - 1)), Err(Ok(Error::TooSmallToPay)));
    assert_eq!(s.shares(&ada), 10 * UNITS, "a refusal moves nothing");
    assert_eq!(s.pool.take_out(&ada, &UNITS), 1);
    // One share unit more pays the same one unit of test money: the sum rounds down.
    assert_eq!(s.pool.take_out(&ada, &(UNITS + 1)), 1);
    assert_eq!(s.balance(&ada), XLM - 10 + 2);
}

#[test]
fn only_the_saver_takes_out_their_own_shares_with_one_signature() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    let stranger = s.wallet(10 * XLM);
    s.pool.put_in(&ada, &(10 * XLM));
    s.pool.put_in(&stranger, &(10 * XLM));
    let args: Args = (&ada, 10 * SHARE).into_val(&s.e);
    let take_out = |pool: &PoolClient| pool.try_take_out(&ada, &(10 * SHARE)).is_ok();
    // Nobody signed.
    s.e.set_auths(&[]);
    assert!(!take_out(&s.pool));
    // A stranger signed a call that names Ada as the saver.
    assert!(!s.goes_through_signed_by(&stranger, "take_out", &args, None, take_out));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (0, 10 * SHARE));
    // Ada signs alone. The pool pays from its own money, so nothing is signed beneath the call.
    assert!(s.goes_through_signed_by(&ada, "take_out", &args, None, take_out));
    assert_eq!((s.balance(&ada), s.shares(&ada), s.shares(&stranger)), (10 * XLM, 0, 10 * SHARE));
}

// ----------------------------------------------------------------- the reward

#[test]
fn a_reward_makes_every_share_worth_more_and_makes_no_new_shares() {
    let s = Scene::new();
    let ada = s.wallet(60 * XLM);
    let bo = s.wallet(40 * XLM);
    s.fund(&s.owner, 10 * XLM);
    s.pool.put_in(&ada, &(60 * XLM));
    s.pool.put_in(&bo, &(40 * XLM));
    assert_eq!(s.pool.pool_info().one_share_worth, XLM);

    s.pool.add_reward(&(10 * XLM));

    let info = s.pool.pool_info();
    assert_eq!(info.shares, 100 * SHARE, "a reward makes no new shares");
    assert_eq!(info.money, 110 * XLM);
    assert_eq!(s.balance(&s.owner), 0, "the owner paid the reward");
    // 110 test XLM over 100 shares: each share went from 1 to 1.1 test XLM. The
    // vault rounds every sum down, so each figure reads one unit under.
    assert_eq!(info.one_share_worth, 10_999_999);
    assert_eq!(s.pool.saver_info(&ada), SaverInfo { shares: 60 * SHARE, worth: 659_999_999 });
    assert_eq!(s.pool.saver_info(&bo), SaverInfo { shares: 40 * SHARE, worth: 439_999_999 });
}

#[test]
fn a_saver_who_joins_after_a_reward_pays_the_new_value_and_everyone_leaves_with_their_part() {
    let s = Scene::new();
    let ada = s.wallet(60 * XLM);
    let bo = s.wallet(40 * XLM);
    let cy = s.wallet(11 * XLM);
    s.fund(&s.owner, 10 * XLM);
    s.pool.put_in(&ada, &(60 * XLM));
    s.pool.put_in(&bo, &(40 * XLM));
    s.pool.add_reward(&(10 * XLM));

    // Cy pays 11 test XLM at 1.1 a share: about 10 shares, not 11.
    assert_eq!(s.pool.put_in(&cy, &(11 * XLM)), 100_000_000_009_090);
    // He holds what he paid, and the earlier savers keep the whole reward.
    assert_eq!(s.worth(&cy), 109_999_999);
    assert_eq!((s.worth(&ada), s.worth(&bo)), (659_999_999, 439_999_999));

    // Everyone hands back every share.
    let ada_paid = s.pool.take_out(&ada, &s.shares(&ada));
    let bo_paid = s.pool.take_out(&bo, &s.shares(&bo));
    let cy_paid = s.pool.take_out(&cy, &s.shares(&cy));
    assert_eq!((ada_paid, bo_paid, cy_paid), (659_999_999, 440_000_000, 110_000_000));
    assert_eq!(s.pool.pool_info().shares, 0);
    // The 121 test XLM that went in add up to the last unit: one unit of rounding stays in the pool.
    assert_eq!(s.balance(&s.id), 1);
    assert_eq!(ada_paid + bo_paid + cy_paid + 1, 121 * XLM);
}

#[test]
fn only_the_owner_adds_a_reward_and_their_one_signature_covers_it_and_its_payment() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    s.fund(&s.owner, 5 * XLM);
    s.pool.put_in(&ada, &(5 * XLM));
    let args: Args = (2 * XLM,).into_val(&s.e);
    let add_reward = |pool: &PoolClient| pool.try_add_reward(&(2 * XLM)).is_ok();
    // Nobody signed.
    s.e.set_auths(&[]);
    assert!(!add_reward(&s.pool));
    // A saver signed, with a payment of her own beneath the call: she is not the owner.
    assert!(!s.goes_through_signed_by(&ada, "add_reward", &args, Some(2 * XLM), add_reward));
    // The owner signed the call, but not the payment beneath it.
    assert!(!s.goes_through_signed_by(&s.owner, "add_reward", &args, None, add_reward));
    assert_eq!((s.balance(&s.owner), s.balance(&ada), s.balance(&s.id)), (5 * XLM, 5 * XLM, 5 * XLM));
    // The owner signs once, for the call and the payment beneath it.
    assert!(s.goes_through_signed_by(&s.owner, "add_reward", &args, Some(2 * XLM), add_reward));
    assert_eq!((s.balance(&s.owner), s.balance(&s.id)), (3 * XLM, 7 * XLM));
}

#[test]
fn a_reward_of_zero_or_less_or_of_more_than_the_owner_holds_is_refused() {
    let s = Scene::new();
    let ada = s.wallet(XLM);
    s.fund(&s.owner, 5 * XLM);
    s.pool.put_in(&ada, &XLM);
    assert_eq!(s.pool.try_add_reward(&0), Err(Ok(Error::AmountNotPositive)));
    assert_eq!(s.pool.try_add_reward(&-1), Err(Ok(Error::AmountNotPositive)));
    assert_eq!(s.pool.try_add_reward(&(5 * XLM + 1)), Err(Ok(Error::NotEnoughTestMoney)));
    assert_eq!((s.balance(&s.owner), s.balance(&s.id)), (5 * XLM, XLM), "a refusal moves nothing");
    // One unit less than the owner holds, then exactly the unit that is left, then nothing is left.
    s.pool.add_reward(&(5 * XLM - 1));
    assert_eq!(s.balance(&s.owner), 1);
    s.pool.add_reward(&1);
    assert_eq!((s.balance(&s.owner), s.balance(&s.id)), (0, 6 * XLM));
    assert_eq!(s.pool.try_add_reward(&1), Err(Ok(Error::NotEnoughTestMoney)));
}

/// A pool whose savers hold exactly one whole share and `past` share units
/// more (or fewer, below zero) in all, and whose owner has 10 test XLM.
fn pool_with_one_share_and(past: i128) -> Scene {
    let s = Scene::new();
    let ada = s.wallet(XLM);
    let bo = s.wallet(XLM);
    s.fund(&s.owner, 10 * XLM);
    s.pool.put_in(&ada, &XLM);
    if past != 0 {
        // Bo's put-in makes 2,000,000 share units. Ada hands back all of those but `past`.
        s.pool.put_in(&bo, &2);
        s.pool.take_out(&ada, &(2 * UNITS - past));
    }
    assert_eq!(s.pool.pool_info().shares, SHARE + past);
    s
}

#[test]
fn a_reward_needs_savers_who_hold_at_least_one_whole_share_in_all() {
    // Nobody holds a share: the reward would reach nobody.
    let s = Scene::new();
    s.fund(&s.owner, 10 * XLM);
    assert_eq!(s.pool.try_add_reward(&XLM), Err(Ok(Error::LessThanOneShare)));
    // One share unit short of one whole share.
    let s = pool_with_one_share_and(-1);
    assert_eq!(s.pool.try_add_reward(&XLM), Err(Ok(Error::LessThanOneShare)));
    assert_eq!(s.balance(&s.owner), 10 * XLM, "a refusal moves nothing");
    // Exactly one whole share, and one share unit more.
    for past in [0, 1] {
        let s = pool_with_one_share_and(past);
        s.pool.add_reward(&XLM);
        assert_eq!(s.balance(&s.owner), 9 * XLM);
    }
}

#[test]
fn the_share_units_nobody_holds_take_at_most_a_ten_millionth_of_a_reward() {
    // The smallest pool that takes a reward: one saver with one whole share.
    let s = Scene::new();
    let ada = s.wallet(XLM);
    s.fund(&s.owner, 10 * XLM);
    s.pool.put_in(&ada, &XLM);
    s.pool.add_reward(&(10 * XLM));
    // The reward is split by share units: Ada's 10,000,000,000,000 and the vault's
    // 1,000,000 that nobody holds. Of the reward's 100,000,000 units, 10 reach nobody.
    assert_eq!(s.pool.take_out(&ada, &s.shares(&ada)), 11 * XLM - 10);
    assert_eq!(s.balance(&s.id), 10, "what stays in the pool, for ever");
}

#[test]
fn a_reward_into_a_nearly_empty_pool_is_refused_because_most_of_it_would_reach_nobody() {
    // The smallest saver there is holds 1,000,000 share units, as many as the vault
    // counts for nobody: half of a reward would stay in the pool for ever.
    let s = Scene::new();
    let ada = s.wallet(XLM);
    s.fund(&s.owner, 20 * XLM);
    s.pool.put_in(&ada, &1);
    assert_eq!(s.pool.try_add_reward(&(10 * XLM)), Err(Ok(Error::LessThanOneShare)));

    // The same after ordinary use: a saver joins after a reward, so his shares do
    // not end on a round number, and he hands back the 10 whole shares.
    let s = Scene::new();
    let ada = s.wallet(100 * XLM);
    let cy = s.wallet(11 * XLM);
    s.fund(&s.owner, 20 * XLM);
    s.pool.put_in(&ada, &(100 * XLM));
    s.pool.add_reward(&(10 * XLM));
    assert_eq!(s.pool.put_in(&cy, &(11 * XLM)), 10 * SHARE + 9_090);
    s.pool.take_out(&ada, &s.shares(&ada));
    s.pool.take_out(&cy, &(10 * SHARE));
    // What Cy still holds is worth less than one unit of test money.
    assert_eq!(s.pool.saver_info(&cy), SaverInfo { shares: 9_090, worth: 0 });
    // All but a hundredth of a reward now would go to the share units nobody holds.
    assert_eq!(s.pool.try_add_reward(&(10 * XLM)), Err(Ok(Error::LessThanOneShare)));
    assert_eq!(s.balance(&s.owner), 10 * XLM, "the owner keeps the reward");
}

// ------------------------------------------------------ the vault's two guards

#[test]
fn test_money_sent_to_an_empty_pool_cannot_take_the_first_savers_money() {
    let s = Scene::new();
    let sender = s.wallet(1000 * XLM);
    // 1,000 test XLM arrive before anyone saves: a share is worth far more than 1 test XLM at once.
    s.send_to_pool(&sender, 1000 * XLM);
    let ada = s.wallet(XLM);
    let shares = s.pool.put_in(&ada, &XLM);
    assert_eq!(shares, 999);
    // The first saver still gets back what she paid, less a thousandth lost to rounding.
    assert_eq!(s.pool.take_out(&ada, &shares), 9_990_009);
    // The sender holds no shares, so the pool pays them nothing.
    assert_eq!(s.pool.try_take_out(&sender, &1), Err(Ok(Error::NotEnoughShares)));
}

#[test]
fn a_wallet_that_inflates_a_nearly_empty_pool_loses_far_more_than_the_next_saver() {
    let s = Scene::new();
    let first = s.wallet(1000 * XLM + 1);
    let next = s.wallet(500 * XLM);
    // The first wallet saves the smallest amount, then sends 1,000 test XLM straight to the pool.
    let first_shares = s.pool.put_in(&first, &1);
    s.send_to_pool(&first, 1000 * XLM);
    // The next saver's 500 test XLM still make shares, and pay back all but 3,333 units.
    let next_shares = s.pool.put_in(&next, &(500 * XLM));
    assert_eq!(next_shares, 999_999);
    assert_eq!(s.pool.take_out(&next, &next_shares), 500 * XLM - 3_333);
    // The first wallet gets back about half of what it sent: the share units nobody holds keep the rest.
    assert_eq!(s.pool.take_out(&first, &first_shares), 5_000_001_667);
    assert_eq!(s.balance(&first), 5_000_001_667);
}

#[test]
fn a_put_in_too_small_for_one_share_unit_is_refused_and_the_smallest_that_makes_one_is_accepted() {
    // 999,999 units of test money in an empty pool: one more unit still makes one share unit.
    let s = Scene::new();
    s.send_to_pool(&s.wallet(999_999), 999_999);
    let ada = s.wallet(XLM);
    assert_eq!(s.pool.put_in(&ada, &1), 1);

    // 1,000,000 units: one unit of test money would make no share unit, so it is refused. Two make one.
    let s = Scene::new();
    s.send_to_pool(&s.wallet(1_000_000), 1_000_000);
    let ada = s.wallet(XLM);
    assert_eq!(s.pool.try_put_in(&ada, &1), Err(Ok(Error::TooSmallForAShare)));
    assert_eq!((s.balance(&ada), s.shares(&ada)), (XLM, 0), "a refusal moves nothing");
    assert_eq!(s.pool.put_in(&ada, &2), 1);
}

// ------------------------------------------------------- adding up, and time

#[test]
fn test_money_adds_up_to_the_last_unit_and_rounding_never_favours_a_saver() {
    let s = Scene::new();
    let ada = s.wallet(100 * XLM);
    let bo = s.wallet(100 * XLM);
    s.fund(&s.owner, 100 * XLM);
    let everything = 300 * XLM;
    let adds_up = |s: &Scene| {
        let held = s.balance(&ada) + s.balance(&bo) + s.balance(&s.owner) + s.balance(&s.id);
        assert_eq!(held, everything, "no unit of test money is made or lost");
        assert_eq!(s.pool.pool_info().money, s.balance(&s.id));
    };

    // Awkward amounts, so that every sum has a remainder to round.
    s.pool.put_in(&ada, &12_345_678);
    adds_up(&s);
    s.pool.add_reward(&3_333_333);
    adds_up(&s);
    s.pool.put_in(&bo, &76_543_211);
    adds_up(&s);
    s.pool.take_out(&ada, &(s.shares(&ada) / 3));
    adds_up(&s);
    s.pool.add_reward(&7_777_777);
    adds_up(&s);
    s.pool.put_in(&ada, &1);
    adds_up(&s);
    s.pool.take_out(&bo, &s.shares(&bo));
    adds_up(&s);
    s.pool.take_out(&ada, &s.shares(&ada));
    adds_up(&s);

    // Every share is handed back. The savers hold what they paid and the two rewards,
    // less the few units that rounding left in the pool: never one unit more.
    let rewards = 3_333_333 + 7_777_777;
    let left = s.balance(&s.id);
    assert_eq!(s.balance(&ada) + s.balance(&bo), 200 * XLM + rewards - left);
    assert!((0..10).contains(&left), "{left} units stay in the pool");
    // Bo joined after the first reward: he gains only from the second.
    assert!(s.balance(&bo) > 100 * XLM && s.balance(&bo) < 100 * XLM + 7_777_777);
}

#[test]
fn an_emptied_pool_keeps_what_rounding_left_and_the_next_shares_start_at_that_value() {
    let s = Scene::new();
    let ada = s.wallet(300 * XLM);
    s.fund(&s.owner, 10 * XLM);
    s.pool.put_in(&ada, &(100 * XLM));
    s.pool.add_reward(&(10 * XLM));
    assert_eq!(s.pool.pool_info().one_share_worth, 10_999_999);
    // The only saver hands back every share. Rounding leaves one unit of test money in the pool.
    assert_eq!(s.pool.take_out(&ada, &s.shares(&ada)), 110 * XLM - 1);
    let emptied = s.pool.pool_info();
    assert_eq!((emptied.money, emptied.shares), (1, 0));
    // With no shares left, the vault's sum prices one share from that unit and its
    // own: 2 test XLM. No reward was added, and the figure is neither 1 nor 1.0999999.
    assert_eq!(emptied.one_share_worth, 2 * XLM);
    // The next put-in pays that value: half as many shares, worth what was paid.
    assert_eq!(s.pool.put_in(&ada, &(100 * XLM)), 50 * SHARE);
    assert_eq!(s.worth(&ada), 100 * XLM);
    assert_eq!(s.pool.pool_info().one_share_worth, 2 * XLM);
}

#[test]
fn waiting_changes_no_figure_and_a_reward_does() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    s.fund(&s.owner, XLM);
    s.pool.put_in(&ada, &(10 * XLM));
    let before = (s.pool.pool_info(), s.pool.saver_info(&ada));
    // A year passes.
    s.e.ledger().set_timestamp(s.e.ledger().timestamp() + 365 * 24 * 60 * 60);
    assert_eq!((s.pool.pool_info(), s.pool.saver_info(&ada)), before);
    // Only the owner's reward moves the value.
    s.pool.add_reward(&XLM);
    assert_eq!(s.pool.pool_info().one_share_worth, 10_999_999);
}

// ------------------------------------------------------------ staying alive

#[test]
fn every_change_keeps_the_pool_and_the_savers_share_record_alive_for_30_days() {
    let s = Scene::new();
    let ada = s.wallet(10 * XLM);
    let bo = s.wallet(10 * XLM);
    s.fund(&s.owner, 10 * XLM);
    let two_days_later = |s: &Scene| s.e.ledger().set_sequence_number(s.e.ledger().sequence() + TWO_DAYS);

    s.pool.put_in(&ada, &(10 * XLM));
    assert_eq!((s.pool_record_ttl(), s.share_record_ttl(&ada)), (THIRTY_DAYS, THIRTY_DAYS));

    // Two days on, both lifetimes are below the top-up line. Bo's put-in tops up the pool and his own record.
    two_days_later(&s);
    assert_eq!((s.pool_record_ttl(), s.share_record_ttl(&ada)), (THIRTY_DAYS - TWO_DAYS, THIRTY_DAYS - TWO_DAYS));
    s.pool.put_in(&bo, &(10 * XLM));
    assert_eq!((s.pool_record_ttl(), s.share_record_ttl(&bo)), (THIRTY_DAYS, THIRTY_DAYS));
    assert_eq!(s.share_record_ttl(&ada), THIRTY_DAYS - TWO_DAYS, "Ada's record was not touched");

    // A take-out tops up the pool and the saver's record.
    two_days_later(&s);
    s.pool.take_out(&ada, &SHARE);
    assert_eq!((s.pool_record_ttl(), s.share_record_ttl(&ada)), (THIRTY_DAYS, THIRTY_DAYS));

    // A reward tops up the pool's own record.
    two_days_later(&s);
    assert_eq!(s.pool_record_ttl(), THIRTY_DAYS - TWO_DAYS);
    s.pool.add_reward(&XLM);
    assert_eq!(s.pool_record_ttl(), THIRTY_DAYS);
}
