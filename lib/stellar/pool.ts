/**
 * The app's calls to its `pool` contract (`contracts/pool/`): a savings pool
 * where each saver holds shares, and a reward from the owner makes every share
 * worth more.
 *
 * Two kinds of number travel here, each a whole number in a `bigint`:
 *
 *  - test money, counted in stroops (10,000,000 in one test XLM);
 *  - shares, counted in share units. One whole share is 10 to the power
 *    `shareDecimals` share units ({@link wholeShare}): 13 decimals while the
 *    pool holds test XLM.
 *
 * Built on the three general calls of `contract.ts`, as `docs/stellar/contracts.md`
 * says ("Calling it from the page"):
 *
 *  - {@link readPool}: the pool's facts, one read-only question (`pool_info`):
 *    the one reading a page makes as it loads;
 *  - {@link readSaver}: one wallet's shares and what the pool pays for them
 *    now, one read (`saver_info`);
 *  - {@link preparePutIn}, {@link prepareTakeOut} and {@link prepareReward}: a
 *    put-in, a take-out (each the saver's own) or a reward (the owner only),
 *    prepared for the connected wallet to sign;
 *  - {@link putIn}, {@link takeOut} and {@link addReward}: prepared, signed in
 *    the wallet (`signWithWallet`) and sent (`sendCall`), each step reported
 *    through `onStage` so the page can say what it waits for.
 *
 * Every answer is `{ ok: true, ... }` or `{ ok: false, reason, code? }`, where
 * `reason` is one of `STELLAR_PROBLEMS` and `code` is the contract's own number
 * when it said no (`call-refused`, {@link POOL_REFUSALS}). Every answer the
 * network gives is checked for its shape before use.
 *
 * The contract's address comes from its record, through
 * `loadContractRecord('pool')` on the server; never written here.
 */

import { prepareCall, readContract, sendCall } from './contract.ts';
import type { ContractArgument } from './contract.ts';
import { signWithWallet } from './freighter.ts';
import { isRecord } from './http.ts';
import { isAccountAddress, isContractAddress } from './network.ts';
import type { Endpoints, StellarProblem } from './network.ts';

/**
 * The contract's own refusals, by the numbers in `contracts/pool/src/lib.rs`.
 * A page gives each one its own words. The contract has two more, 906 and 907
 * (a share name or short name of a wrong length), which only a publish can meet.
 */
export const POOL_REFUSALS = Object.freeze({
  /** An amount of test money, or a number of shares, of zero or less. */
  amountNotPositive: 900,
  /** The wallet holds less test money than it wants to pay in. */
  notEnoughTestMoney: 901,
  /** The amount is too small to make even one share unit at the pool's value now. */
  tooSmallForAShare: 902,
  /** The saver holds fewer shares than they want to hand back. */
  notEnoughShares: 903,
  /** The shares are worth less than the smallest unit of test money now. */
  tooSmallToPay: 904,
  /** The savers hold less than one whole share in all, so most of a reward would reach no saver. */
  lessThanOneShare: 905,
} as const);

/**
 * The test money's own refusal of a payment larger than the wallet can make.
 * It can reach a page through a put-in or a reward of nearly everything a
 * wallet holds: a wallet must keep a small part of its test XLM.
 */
export const TEST_MONEY_NOT_ENOUGH = 10;

/** The longest share name the contract takes (32 bytes, so at most 32 characters). */
const MOST_NAME_CHARACTERS = 32;

/** The longest short name of a share the contract takes (12 bytes). */
const MOST_SYMBOL_CHARACTERS = 12;

/** The most decimals a share can have and one whole share still be counted. */
const MOST_SHARE_DECIMALS = 38;

/** A call that did not go ahead, and why. `code` is the contract's own number when it refused. */
export type PoolProblem = { readonly ok: false; readonly reason: StellarProblem; readonly code?: number };

/** The pool's facts, as the contract's `pool_info` answers them. */
export type PoolFacts = {
  /** The owner's wallet: the only one that adds a reward. */
  readonly owner: string;
  /** The test money's contract: the money this pool holds. */
  readonly moneyContract: string;
  /** The share's name, as the owner chose it when publishing ("Pool share"). */
  readonly shareName: string;
  /** The share's short name ("POOL"). */
  readonly shareSymbol: string;
  /** How many decimals a share has: one whole share is {@link wholeShare} share units. */
  readonly shareDecimals: number;
  /** What one whole share is worth now, in stroops. */
  readonly oneShareWorth: bigint;
  /** The test money the pool holds, in stroops. */
  readonly money: bigint;
  /** The share units that savers hold in all. */
  readonly shares: bigint;
};

export type PoolReading = ({ readonly ok: true } & PoolFacts) | PoolProblem;

export type SaverReading =
  | {
      readonly ok: true;
      /** The share units this wallet holds. */
      readonly shares: bigint;
      /** What the pool pays for all of them now, in stroops. */
      readonly worth: bigint;
    }
  | PoolProblem;

export type PreparedPoolCall = { readonly ok: true; readonly xdr: string } | PoolProblem;

/** How a put-in, a take-out or a reward ended. `hash` is set when it is, or may be, on the network. */
export type PoolChange =
  | { readonly ok: true; readonly hash: string }
  | (PoolProblem & { readonly hash: string | null });

/** The steps of a put-in, a take-out or a reward, in order. */
export type PoolStage = 'preparing' | 'approving' | 'sending';

const UNEXPECTED: PoolProblem = Object.freeze({ ok: false, reason: 'unexpected-answer' });

function problemOf(reading: { readonly reason: StellarProblem; readonly code?: number }): PoolProblem {
  return reading.code === undefined ? { ok: false, reason: reading.reason } : { ok: false, reason: reading.reason, code: reading.code };
}

function isText(value: unknown, most: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= most;
}

function isCount(value: unknown): value is bigint {
  return typeof value === 'bigint' && value >= BigInt(0);
}

function isShareDecimals(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MOST_SHARE_DECIMALS;
}

const address = (value: string): ContractArgument => ({ type: 'address', value });
const whole = (value: bigint): ContractArgument => ({ type: 'i128', value });

/** The share units in one whole share: 10 to the power `shareDecimals`. */
export function wholeShare(shareDecimals: number): bigint {
  return BigInt(`1${'0'.repeat(shareDecimals)}`);
}

/** The pool's facts: one read, nothing signed. The one reading a page makes as it loads. */
export async function readPool(contractId: string, endpoints?: Endpoints): Promise<PoolReading> {
  const reading = await readContract(contractId, 'pool_info', [], endpoints);
  if (!reading.ok) return problemOf(reading);
  const info = reading.value;
  if (!isRecord(info)) return UNEXPECTED;
  if (!isAccountAddress(info.owner) && !isContractAddress(info.owner)) return UNEXPECTED;
  if (!isContractAddress(info.money_contract)) return UNEXPECTED;
  if (!isText(info.share_name, MOST_NAME_CHARACTERS) || !isText(info.share_symbol, MOST_SYMBOL_CHARACTERS)) return UNEXPECTED;
  if (!isShareDecimals(info.share_decimals)) return UNEXPECTED;
  if (!isCount(info.one_share_worth) || !isCount(info.money) || !isCount(info.shares)) return UNEXPECTED;
  return {
    ok: true,
    owner: info.owner,
    moneyContract: info.money_contract,
    shareName: info.share_name,
    shareSymbol: info.share_symbol,
    shareDecimals: info.share_decimals,
    oneShareWorth: info.one_share_worth,
    money: info.money,
    shares: info.shares,
  };
}

/** How many share units `wallet` (`G...`) holds and what the pool pays for them now: one read, nothing signed. */
export async function readSaver(contractId: string, wallet: string, endpoints?: Endpoints): Promise<SaverReading> {
  if (!isAccountAddress(wallet)) return { ok: false, reason: 'invalid-address' };
  const reading = await readContract(contractId, 'saver_info', [address(wallet)], endpoints);
  if (!reading.ok) return problemOf(reading);
  const info = reading.value;
  if (!isRecord(info) || !isCount(info.shares) || !isCount(info.worth)) return UNEXPECTED;
  return { ok: true, shares: info.shares, worth: info.worth };
}

/** A saver's put-in of `amount` stroops of their own test money, prepared for that saver's wallet to sign. */
export async function preparePutIn(
  contractId: string,
  saver: string,
  amount: bigint,
  endpoints?: Endpoints,
): Promise<PreparedPoolCall> {
  const prepared = await prepareCall(contractId, 'put_in', [address(saver), whole(amount)], saver, endpoints);
  return prepared.ok ? { ok: true, xdr: prepared.xdr } : problemOf(prepared);
}

/** A saver's take-out for `shares` of their own share units, prepared for that saver's wallet to sign. */
export async function prepareTakeOut(
  contractId: string,
  saver: string,
  shares: bigint,
  endpoints?: Endpoints,
): Promise<PreparedPoolCall> {
  const prepared = await prepareCall(contractId, 'take_out', [address(saver), whole(shares)], saver, endpoints);
  return prepared.ok ? { ok: true, xdr: prepared.xdr } : problemOf(prepared);
}

/** The owner's reward of `amount` stroops of their own test money, prepared for the owner's wallet to sign. */
export async function prepareReward(
  contractId: string,
  owner: string,
  amount: bigint,
  endpoints?: Endpoints,
): Promise<PreparedPoolCall> {
  const prepared = await prepareCall(contractId, 'add_reward', [whole(amount)], owner, endpoints);
  return prepared.ok ? { ok: true, xdr: prepared.xdr } : problemOf(prepared);
}

/**
 * Sends what the wallet signed and waits a bounded time. One that may still go
 * through is `still-pending` with its `hash`; one refused on the network keeps
 * its `hash` too (it is on the explorer). One the network never took has none.
 */
export async function sendSignedPoolCall(signedXdr: string, endpoints?: Endpoints): Promise<PoolChange> {
  const sent = await sendCall(signedXdr, endpoints);
  if (sent.ok) return { ok: true, hash: sent.hash };
  const hash = sent.hash ?? null;
  if (sent.status === 'pending') return { ok: false, reason: 'still-pending', hash };
  return { ...problemOf(sent), hash: sent.status === 'failed' ? hash : null };
}

async function prepareSignSend(
  wallet: string,
  prepare: () => Promise<PreparedPoolCall>,
  onStage: (stage: PoolStage) => void,
  endpoints?: Endpoints,
): Promise<PoolChange> {
  onStage('preparing');
  const prepared = await prepare();
  if (!prepared.ok) return { ...prepared, hash: null };
  onStage('approving');
  const signed = await signWithWallet(prepared.xdr, wallet);
  if (!signed.ok) return { ok: false, reason: signed.reason, hash: null };
  onStage('sending');
  return sendSignedPoolCall(signed.signedXdr, endpoints);
}

const NO_STAGES = (): void => {};

/** A saver pays `amount` stroops into the pool and receives shares: prepared, signed in their wallet, sent. */
export function putIn(
  contractId: string,
  saver: string,
  amount: bigint,
  onStage: (stage: PoolStage) => void = NO_STAGES,
  endpoints?: Endpoints,
): Promise<PoolChange> {
  return prepareSignSend(saver, () => preparePutIn(contractId, saver, amount, endpoints), onStage, endpoints);
}

/** A saver hands back `shares` share units and receives test money: prepared, signed in their wallet, sent. */
export function takeOut(
  contractId: string,
  saver: string,
  shares: bigint,
  onStage: (stage: PoolStage) => void = NO_STAGES,
  endpoints?: Endpoints,
): Promise<PoolChange> {
  return prepareSignSend(saver, () => prepareTakeOut(contractId, saver, shares, endpoints), onStage, endpoints);
}

/** The owner pays `amount` stroops into the pool as a reward: prepared, signed in the owner's wallet, sent. */
export function addReward(
  contractId: string,
  owner: string,
  amount: bigint,
  onStage: (stage: PoolStage) => void = NO_STAGES,
  endpoints?: Endpoints,
): Promise<PoolChange> {
  return prepareSignSend(owner, () => prepareReward(contractId, owner, amount, endpoints), onStage, endpoints);
}
