/**
 * The savings pool's numbers and refusals, in words.
 *
 * Two kinds of number reach the page from `lib/stellar/pool.ts`, each a whole
 * number in a `bigint`: test XLM counted in its smallest part (10,000,000 in
 * one test XLM), and shares counted in share units (one whole share is 10 to
 * the power of the share's decimals). This file turns both into text a person
 * reads, and turns a typed number of shares back into share units.
 *
 * A number is cut, never rounded up: the page never shows more than there is.
 *
 * Pure, with no network: the page and the checks in `tests/` call the same code.
 */

import { formatDecimal } from '../lib/format.js';
import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { formatTestMoney } from '../lib/stellar/network.ts';
import type { StellarProblem } from '../lib/stellar/network.ts';
import { POOL_REFUSALS, TEST_MONEY_NOT_ENOUGH } from '../lib/stellar/pool.ts';

import { amountProblemWords, readAmount } from './amount-text.ts';
import type { AmountProblem } from './amount-text.ts';
import { problemWords } from './stellar-problems.ts';

/** Shares are typed and shown with at most 7 decimals, as test XLM is. */
const SHOWN_DECIMALS = 7;

function tenToThe(power: number): bigint {
  return BigInt(`1${'0'.repeat(power)}`);
}

/**
 * The share units the page shows for `units`: the same number, cut below the
 * seventh decimal of a share. A saver can hold a little more than they see.
 */
export function shownShareUnits(units: bigint, shareDecimals: number): bigint {
  if (shareDecimals <= SHOWN_DECIMALS) return units;
  const part = tenToThe(shareDecimals - SHOWN_DECIMALS);
  return units - (units % part);
}

/** An amount of test XLM in words: "12.5 test XLM" in English, "12,5 test XLM" in Turkish. */
export function testMoneyWords(amount: bigint, locale: Locale): string {
  return t('stellar.testMoney', locale, { amount: formatDecimal(formatTestMoney(amount), locale) });
}

/**
 * Share units as a number of shares, with at most 7 decimals: "60",
 * "9.090909". What is smaller than the seventh decimal is cut.
 */
export function sharesNumber(units: bigint, shareDecimals: number, locale: Locale): string {
  const shown =
    shareDecimals >= SHOWN_DECIMALS
      ? units / tenToThe(shareDecimals - SHOWN_DECIMALS)
      : units * tenToThe(SHOWN_DECIMALS - shareDecimals);
  // `formatTestMoney` writes any whole number of ten-millionths as a decimal, which is what `shown` is.
  return formatDecimal(formatTestMoney(shown), locale);
}

export type SharesReading = { readonly ok: true; readonly units: bigint } | { readonly ok: false; readonly problem: AmountProblem };

/** A typed number of shares, read the way the person meant it (`amount-text.ts`), as share units. */
export function readShares(typed: string, shareDecimals: number, locale: Locale): SharesReading {
  const reading = readAmount(typed, locale);
  if (!reading.ok) return reading;
  // `reading.stroops` is the typed number in ten-millionths, whatever it counts.
  if (shareDecimals >= SHOWN_DECIMALS) return { ok: true, units: reading.stroops * tenToThe(shareDecimals - SHOWN_DECIMALS) };
  const part = tenToThe(SHOWN_DECIMALS - shareDecimals);
  if (reading.stroops % part !== BigInt(0)) return { ok: false, problem: 'too-many-decimals' };
  return { ok: true, units: reading.stroops / part };
}

/** Why a typed amount or number of shares cannot be used: the kit's reasons, and the two limits the page knows. */
export type TypedProblem = AmountProblem | 'more-than-wallet' | 'more-than-shares';

/** The words for a typed amount of test XLM that cannot be used. */
export function typedProblemWords(problem: TypedProblem, locale: Locale): string {
  if (problem === 'more-than-wallet') return t('pool.refusal.notEnoughTestMoney', locale);
  if (problem === 'more-than-shares') return t('pool.refusal.notEnoughShares', locale);
  return amountProblemWords(problem, locale);
}

/**
 * The words for a typed number of shares that cannot be used. The kit's own
 * words speak of an amount of money, so shares have theirs. Each key is
 * written out rather than built, so that word checks can see it.
 */
export function sharesProblemWords(problem: TypedProblem, locale: Locale): string {
  switch (problem) {
    case 'empty':
      return t('pool.shares.empty', locale);
    case 'not-positive':
      return t('pool.shares.notPositive', locale);
    case 'not-a-number':
    case 'thousands':
      return t('pool.shares.format', locale);
    case 'too-many-decimals':
      // The kit's line names no money: "no more than 7 digits after the decimal point".
      return amountProblemWords(problem, locale);
    case 'too-large':
    case 'more-than-shares':
      return t('pool.refusal.notEnoughShares', locale);
    case 'more-than-wallet':
      return t('pool.refusal.notEnoughTestMoney', locale);
  }
}

/**
 * The words for a call that did not go ahead. When the pool itself said no
 * (`call-refused`), each of its numbers has its own words, and so has the test
 * money's 10; every other reason reads in the kit's words. Each key is written
 * out rather than built, so that word checks can see it.
 */
export function poolProblemWords(problem: { readonly reason: StellarProblem; readonly code?: number }, locale: Locale): string {
  if (problem.reason === 'call-refused') {
    switch (problem.code) {
      case POOL_REFUSALS.amountNotPositive:
        return t('pool.refusal.amountNotPositive', locale);
      case POOL_REFUSALS.notEnoughTestMoney:
        return t('pool.refusal.notEnoughTestMoney', locale);
      case POOL_REFUSALS.tooSmallForAShare:
        return t('pool.refusal.tooSmallForAShare', locale);
      case POOL_REFUSALS.notEnoughShares:
        return t('pool.refusal.notEnoughShares', locale);
      case POOL_REFUSALS.tooSmallToPay:
        return t('pool.refusal.tooSmallToPay', locale);
      case POOL_REFUSALS.lessThanOneShare:
        return t('pool.refusal.lessThanOneShare', locale);
      case TEST_MONEY_NOT_ENOUGH:
        return t('pool.refusal.walletKeepsSome', locale);
      default:
        break;
    }
  }
  return problemWords(problem.reason, locale);
}
