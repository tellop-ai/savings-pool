/**
 * What the savings pool's page shows, decided from what it knows.
 *
 * `pool-area.tsx` finds things out (the pool's reading, the connected wallet,
 * that wallet's shares) and this file decides what each part of the page draws
 * for them. Every state is an ordinary one, shown in words: not published
 * yet, being read, cleared with the test network, nobody saving yet, a pool
 * that everyone left, shares too few for a reward or too small to pay out.
 *
 * Pure, with no network: the page and the checks in `tests/` call the same code.
 */

import type { Locale } from '../lib/i18n/index.js';
import { balanceToStroops } from '../lib/stellar/network.ts';
import { wholeShare } from '../lib/stellar/pool.ts';
import type { PoolChange, PoolFacts, PoolProblem, PoolReading, SaverReading } from '../lib/stellar/pool.ts';

import { readAmount } from './amount-text.ts';
import { poolProblemWords, readShares, shownShareUnits } from './pool-text.ts';
import type { TypedProblem } from './pool-text.ts';
import type { Balance, Outcome } from './wallet-card.tsx';

/** What the pool's card shows. */
export type PoolCardView =
  /** Nobody published the contract yet: the card says what to fill in and where to publish. */
  | { readonly kind: 'not-published' }
  | { readonly kind: 'reading' }
  /** The contract is not on the test network any more: the network was cleared. */
  | { readonly kind: 'gone' }
  | { readonly kind: 'problem'; readonly problem: PoolProblem }
  /** The pool's figures, who holds its shares, and whether it takes a reward now. */
  | { readonly kind: 'shown'; readonly facts: PoolFacts; readonly holders: PoolHolders; readonly takesReward: boolean };

/** Who holds the pool's shares: the card says a line of its own for a pool that nobody is in. */
export type PoolHolders =
  /** No share and no test XLM: nobody has put anything in, or everything was paid out. */
  | 'nobody'
  /**
   * No share, but test XLM stayed in the pool: what rounding left when the last
   * saver took out, or test XLM sent straight to the pool. It belongs to no
   * saver, and it sets the value the next shares start at (not 1 test XLM).
   */
  | 'nobody-with-rest'
  | 'savers';

function poolHolders(facts: PoolFacts): PoolHolders {
  if (facts.shares > BigInt(0)) return 'savers';
  return facts.money > BigInt(0) ? 'nobody-with-rest' : 'nobody';
}

/**
 * Whether the pool takes a reward now: only while the savers hold at least one
 * whole share in all. The pool counts a few share units that nobody holds, and
 * they take their part of every reward. Below one whole share that part is
 * most of the reward and it would stay in the pool for ever, so the contract
 * refuses (`lessThanOneShare`), and the reward form rests.
 */
export function takesReward(facts: PoolFacts): boolean {
  return facts.shares >= wholeShare(facts.shareDecimals);
}

/** The pool's card for the contract's record (`published`) and its reading (`null` while it is read). */
export function poolCardView(published: boolean, reading: PoolReading | null): PoolCardView {
  if (!published) return { kind: 'not-published' };
  if (reading === null) return { kind: 'reading' };
  if (reading.ok) return { kind: 'shown', facts: reading, holders: poolHolders(reading), takesReward: takesReward(reading) };
  if (reading.reason === 'contract-not-found') return { kind: 'gone' };
  return { kind: 'problem', problem: reading };
}

/** The connected wallet's place in the pool, as far as the page has read it. */
export type SaverState =
  | { readonly kind: 'reading' }
  | { readonly kind: 'known'; readonly shares: bigint; readonly worth: bigint }
  | { readonly kind: 'problem'; readonly problem: PoolProblem };

export function saverState(reading: SaverReading): SaverState {
  return reading.ok ? { kind: 'known', shares: reading.shares, worth: reading.worth } : { kind: 'problem', problem: reading };
}

/** What the connected wallet's part of the page shows. */
export type SaverView =
  | { readonly kind: 'waits-for-publish' }
  /** The pool is being read, is gone, or could not be read: its card says which. */
  | { readonly kind: 'waits-for-pool' }
  | { readonly kind: 'reading' }
  | { readonly kind: 'problem'; readonly problem: PoolProblem }
  | {
      readonly kind: 'shown';
      /** The share units this wallet holds, and what the pool pays for all of them now. */
      readonly shares: bigint;
      readonly worth: bigint;
      readonly shareDecimals: number;
      /** Whether the take-out form is open, or why it rests. */
      readonly takeOut: TakeOutState;
    };

/** The take-out form: open, or resting because every press would be refused. */
export type TakeOutState =
  | 'open'
  /** The wallet holds no share. */
  | 'no-shares'
  /**
   * The wallet holds a sliver of a share that is worth less than the smallest
   * part of a test XLM, so the pool would pay nothing for it and refuses
   * (`tooSmallToPay`). A put-in of the smallest amount after a reward makes one.
   */
  | 'worth-nothing';

export function takeOutState(shares: bigint, worth: bigint): TakeOutState {
  if (shares <= BigInt(0)) return 'no-shares';
  return worth > BigInt(0) ? 'open' : 'worth-nothing';
}

/** The saver's part for the pool's card and the wallet's reading. Nothing is read before the pool is shown. */
export function saverView(card: PoolCardView, saver: SaverState): SaverView {
  if (card.kind === 'not-published') return { kind: 'waits-for-publish' };
  if (card.kind !== 'shown') return { kind: 'waits-for-pool' };
  if (saver.kind !== 'known') return saver;
  return {
    kind: 'shown',
    shares: saver.shares,
    worth: saver.worth,
    shareDecimals: card.facts.shareDecimals,
    takeOut: takeOutState(saver.shares, saver.worth),
  };
}

/** Whether `wallet` is the pool's owner: the only wallet that is offered the reward form. */
export function isOwner(card: PoolCardView, wallet: string | null): boolean {
  return card.kind === 'shown' && wallet !== null && card.facts.owner === wallet;
}

/** The test XLM the connected wallet holds, in its smallest part; `null` while it is not known. */
export function heldTestMoney(balance: Balance): bigint | null {
  if (balance.kind === 'not-funded') return BigInt(0);
  return balance.kind === 'funded' ? balanceToStroops(balance.testMoney) : null;
}

/** A typed number checked on the page, before the wallet opens. */
export type TypedCheck = { readonly ok: true; readonly value: bigint } | { readonly ok: false; readonly problem: TypedProblem };

/**
 * A typed amount of test XLM to pay into the pool, as a put-in or as a reward:
 * above zero, and no more than the wallet holds (`held`, when it is known).
 */
export function checkTestMoney(typed: string, held: bigint | null, locale: Locale): TypedCheck {
  const reading = readAmount(typed, locale);
  if (!reading.ok) return reading;
  if (held !== null && reading.stroops > held) return { ok: false, problem: 'more-than-wallet' };
  return { ok: true, value: reading.stroops };
}

/**
 * A typed number of shares to hand back, as share units: above zero, and no
 * more than the `held` share units.
 *
 * The page shows shares cut below the seventh decimal, and after a reward a
 * saver's shares seldom end there. So a saver who types every share the page
 * shows means all of them: the answer is `held` itself, sliver included.
 * Otherwise a sliver worth nothing would stay behind, which no press could
 * take out.
 */
export function checkShares(typed: string, held: bigint, shareDecimals: number, locale: Locale): TypedCheck {
  const reading = readShares(typed, shareDecimals, locale);
  if (!reading.ok) return reading;
  if (reading.units > held) return { ok: false, problem: 'more-than-shares' };
  if (reading.units === shownShareUnits(held, shareDecimals)) return { ok: true, value: held };
  return { ok: true, value: reading.units };
}

/**
 * How a put-in, a take-out or a reward ended, for the line under its form:
 * `done` (with `doneWords`) once the network confirmed it, `pending` when it
 * may still go through, `failed` with the reason's own words otherwise.
 */
export function changeOutcome(change: PoolChange, doneWords: string, locale: Locale): Outcome {
  if (change.ok) return { look: 'done', words: doneWords, hash: change.hash };
  return {
    look: change.reason === 'still-pending' ? 'pending' : 'failed',
    words: poolProblemWords(change, locale),
    hash: change.hash,
  };
}

/** Whether the typed number is cleared: after a change that went through, or one that still may (never send it twice). */
export function clearsTyped(change: PoolChange): boolean {
  return change.ok || change.reason === 'still-pending';
}
