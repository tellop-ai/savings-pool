/**
 * What the savings pool's page decides and says, without drawing anything:
 * `app/pool-view.ts` (which state each part shows, and the checks on a typed
 * number) and `app/pool-text.ts` (shares and test XLM as text, a typed number
 * of shares as share units, and the words for each refusal).
 *
 * Held here: shares are shown with at most 7 decimals, cut and never rounded
 * up, in the reader's own number style; a typed number of shares becomes exact
 * share units; a typed amount is at most what the wallet holds and a typed
 * number of shares at most what the saver holds, each limit exactly on it and
 * one on each side; a saver who types every share the page shows hands back
 * all of them, the sliver below the seventh decimal included; a problem with a
 * typed number of shares speaks of shares, never of an amount; the pool's card
 * follows the record and the reading, and tells a pool nobody is in from one
 * where test XLM stayed behind; the pool takes a reward from exactly one whole
 * share in all; the take-out form rests with no shares and with a sliver worth
 * nothing; the
 * saver's part reads nothing before the pool is shown; only the owner's wallet
 * is offered the reward; each refusal number of the contract, and the test
 * money's 10, has its own words in English and in Turkish; and a change that
 * may still go through is a status, never a failure.
 *
 * Every word is looked up with its language named, so the project's own
 * language (`lib/i18n/language.json`) changes nothing here. Nothing reaches the
 * network.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { amountProblemWords } from '../app/amount-text.ts';
import {
  poolProblemWords,
  readShares,
  sharesNumber,
  sharesProblemWords,
  shownShareUnits,
  testMoneyWords,
  typedProblemWords,
} from '../app/pool-text.ts';
import {
  changeOutcome,
  checkShares,
  checkTestMoney,
  clearsTyped,
  heldTestMoney,
  isOwner,
  poolCardView,
  saverState,
  saverView,
  takeOutState,
  takesReward,
} from '../app/pool-view.ts';
import { problemWords } from '../app/stellar-problems.ts';
import { MESSAGES, t } from '../lib/i18n/index.js';
import { POOL_REFUSALS, TEST_MONEY_NOT_ENOUGH, wholeShare } from '../lib/stellar/pool.ts';

import { CONTRACT_ID, FRIEND, WALLET } from './fixtures/stellar/fake-network.mjs';

const OWNER = WALLET.publicKey();
const SAVER = FRIEND.publicKey();
const BOTH = ['en', 'tr'];

const XLM = BigInt(10_000_000);
/** A share of this pool has 13 decimals: the test money's 7 and the contract's 6 more. */
const DECIMALS = 13;
const SHARE = wholeShare(DECIMALS);
/** The smallest part of a share the page shows or reads: 0.0000001 share. */
const SHOWN_PART = SHARE / XLM;

const FACTS = Object.freeze({
  ok: true,
  owner: OWNER,
  moneyContract: CONTRACT_ID,
  shareName: 'Pool share',
  shareSymbol: 'POOL',
  shareDecimals: DECIMALS,
  oneShareWorth: BigInt(10_999_999),
  money: BigInt(110) * XLM,
  shares: BigInt(100) * SHARE,
});

test('shares are shown with at most 7 decimals, cut and never rounded up', () => {
  assert.equal(sharesNumber(BigInt(60) * SHARE, DECIMALS, 'en'), '60');
  assert.equal(sharesNumber(BigInt(0), DECIMALS, 'en'), '0');
  // 10 test XLM put in at 1.1 a share: 9.0909090909090 shares, shown as 9.090909 (the seventh decimal is 0).
  assert.equal(sharesNumber(BigInt('90909090909090'), DECIMALS, 'en'), '9.090909');
  // The smallest shown part exactly, one share unit under it, and one over it.
  assert.equal(sharesNumber(SHOWN_PART, DECIMALS, 'en'), '0.0000001');
  assert.equal(sharesNumber(SHOWN_PART - BigInt(1), DECIMALS, 'en'), '0');
  assert.equal(sharesNumber(SHOWN_PART + BigInt(1), DECIMALS, 'en'), '0.0000001');
  // Just under a whole share never reads as a whole share.
  assert.equal(sharesNumber(SHARE - BigInt(1), DECIMALS, 'en'), '0.9999999');
});

test('shares and test XLM are written the reader’s way: a point and commas in English, a comma and points in Turkish', () => {
  const units = BigInt(1234) * SHARE + SHARE / BigInt(2);
  assert.equal(sharesNumber(units, DECIMALS, 'en'), '1,234.5');
  assert.equal(sharesNumber(units, DECIMALS, 'tr'), '1.234,5');
  // 1,234.5 test XLM, counted in its smallest part.
  const money = BigInt(1234) * XLM + XLM / BigInt(2);
  assert.equal(testMoneyWords(money, 'en'), t('stellar.testMoney', 'en', { amount: '1,234.5' }));
  assert.equal(testMoneyWords(money, 'tr'), t('stellar.testMoney', 'tr', { amount: '1.234,5' }));
  assert.equal(testMoneyWords(money, 'en'), '1,234.5 test XLM');
  assert.equal(testMoneyWords(money, 'tr'), '1.234,5 test XLM');
  for (const locale of BOTH) assert.match(testMoneyWords(XLM, locale), /test XLM/);
});

test('a share with exactly 7 decimals, or with fewer, is shown just as exactly', () => {
  assert.equal(sharesNumber(BigInt(15_000_000), 7, 'en'), '1.5');
  assert.equal(sharesNumber(BigInt(1), 7, 'en'), '0.0000001');
  assert.equal(sharesNumber(BigInt(150), 2, 'en'), '1.5');
  assert.equal(sharesNumber(BigInt(7), 0, 'en'), '7');
});

test('a typed number of shares becomes exact share units', () => {
  assert.deepEqual(readShares('60', DECIMALS, 'en'), { ok: true, units: BigInt(60) * SHARE });
  assert.deepEqual(readShares('0.0000001', DECIMALS, 'en'), { ok: true, units: SHOWN_PART });
  assert.deepEqual(readShares(' 1,5 ', DECIMALS, 'tr'), { ok: true, units: SHARE + SHARE / BigInt(2) });
  assert.deepEqual(readShares('1.5', 7, 'en'), { ok: true, units: BigInt(15_000_000) });
  // A share with 2 decimals takes 2 typed decimals exactly, and refuses a third that is not 0.
  assert.deepEqual(readShares('1.55', 2, 'en'), { ok: true, units: BigInt(155) });
  assert.deepEqual(readShares('1.550', 2, 'en'), { ok: true, units: BigInt(155) });
  assert.deepEqual(readShares('1.555', 2, 'en'), { ok: false, problem: 'too-many-decimals' });
});

test('a typed number of shares that is no number, zero, negative or too fine is refused with the kit’s reason', () => {
  assert.deepEqual(readShares('', DECIMALS, 'en'), { ok: false, problem: 'empty' });
  assert.deepEqual(readShares('0', DECIMALS, 'en'), { ok: false, problem: 'not-positive' });
  assert.deepEqual(readShares('-1', DECIMALS, 'en'), { ok: false, problem: 'not-positive' });
  assert.deepEqual(readShares('ten', DECIMALS, 'en'), { ok: false, problem: 'not-a-number' });
  assert.deepEqual(readShares('1.000', DECIMALS, 'tr'), { ok: false, problem: 'thousands' });
  // Seven decimals are read; an eighth is refused, never rounded.
  assert.deepEqual(readShares('0.1234567', DECIMALS, 'en'), { ok: true, units: BigInt(1_234_567) * SHOWN_PART });
  assert.deepEqual(readShares('0.12345678', DECIMALS, 'en'), { ok: false, problem: 'too-many-decimals' });
});

test('a typed amount of test XLM is at most what the wallet holds: exactly on it, and one smallest part on each side', () => {
  const held = BigInt(125) * XLM;
  assert.deepEqual(checkTestMoney('125', held, 'en'), { ok: true, value: held });
  assert.deepEqual(checkTestMoney('124.9999999', held, 'en'), { ok: true, value: held - BigInt(1) });
  assert.deepEqual(checkTestMoney('125.0000001', held, 'en'), { ok: false, problem: 'more-than-wallet' });
  // The smallest amount there is, and nothing at all.
  assert.deepEqual(checkTestMoney('0.0000001', held, 'en'), { ok: true, value: BigInt(1) });
  assert.deepEqual(checkTestMoney('0', held, 'en'), { ok: false, problem: 'not-positive' });
  assert.deepEqual(checkTestMoney('', held, 'en'), { ok: false, problem: 'empty' });
  assert.deepEqual(checkTestMoney('12,5', held, 'tr'), { ok: true, value: BigInt(125_000_000) });
});

test('while the wallet’s test XLM is not known, the page leaves that limit to the contract; an empty wallet can pay nothing', () => {
  assert.deepEqual(checkTestMoney('1000000', null, 'en'), { ok: true, value: BigInt(1_000_000) * XLM });
  assert.deepEqual(checkTestMoney('0.0000001', BigInt(0), 'en'), { ok: false, problem: 'more-than-wallet' });
});

test('a typed number of shares is at most what the saver holds: exactly on it, and one shown part on each side', () => {
  const held = BigInt(60) * SHARE;
  assert.deepEqual(checkShares('60', held, DECIMALS, 'en'), { ok: true, value: held });
  assert.deepEqual(checkShares('59.9999999', held, DECIMALS, 'en'), { ok: true, value: held - SHOWN_PART });
  assert.deepEqual(checkShares('60.0000001', held, DECIMALS, 'en'), { ok: false, problem: 'more-than-shares' });
  assert.deepEqual(checkShares('0', held, DECIMALS, 'en'), { ok: false, problem: 'not-positive' });
  // With no shares, every number is too many.
  assert.deepEqual(checkShares('0.0000001', BigInt(0), DECIMALS, 'en'), { ok: false, problem: 'more-than-shares' });
});

test('the page shows a saver’s shares cut below the seventh decimal: the shown share units are never more than the held ones', () => {
  assert.equal(shownShareUnits(BigInt(60) * SHARE, DECIMALS), BigInt(60) * SHARE);
  assert.equal(shownShareUnits(BigInt('100000000009090'), DECIMALS), BigInt(10) * SHARE);
  assert.equal(shownShareUnits(SHOWN_PART - BigInt(1), DECIMALS), BigInt(0));
  assert.equal(shownShareUnits(SHOWN_PART, DECIMALS), SHOWN_PART);
  assert.equal(shownShareUnits(SHOWN_PART + BigInt(1), DECIMALS), SHOWN_PART);
  // A share with 7 decimals or fewer is shown whole.
  assert.equal(shownShareUnits(BigInt(15_000_001), 7), BigInt(15_000_001));
  assert.equal(shownShareUnits(BigInt(155), 2), BigInt(155));
});

test('a saver who types every share the page shows hands back all of them, so that no sliver worth nothing stays behind', () => {
  // The contract's own tests hold this saver: 11 test XLM put in after a reward make 10 shares and 9,090 share units.
  const held = BigInt('100000000009090');
  assert.equal(sharesNumber(held, DECIMALS, 'en'), '10');
  assert.deepEqual(checkShares('10', held, DECIMALS, 'en'), { ok: true, value: held });
  assert.deepEqual(checkShares('10,0', held, DECIMALS, 'tr'), { ok: true, value: held });
  // One shown part fewer is a number of its own: exactly what was typed, and the rest stays.
  assert.deepEqual(checkShares('9.9999999', held, DECIMALS, 'en'), { ok: true, value: BigInt(10) * SHARE - SHOWN_PART });
  // One shown part more is more than the saver holds, sliver or not.
  assert.deepEqual(checkShares('10.0000001', held, DECIMALS, 'en'), { ok: false, problem: 'more-than-shares' });

  // The same for shares that end in the middle of the shown decimals.
  const uneven = BigInt('45454545458677');
  assert.equal(sharesNumber(uneven, DECIMALS, 'en'), '4.5454545');
  assert.deepEqual(checkShares('4.5454545', uneven, DECIMALS, 'en'), { ok: true, value: uneven });
  assert.deepEqual(checkShares('4.5454544', uneven, DECIMALS, 'en'), { ok: true, value: BigInt('45454544000000') });
  assert.deepEqual(checkShares('4.5454546', uneven, DECIMALS, 'en'), { ok: false, problem: 'more-than-shares' });

  // A sliver alone shows as 0 shares, and no number can be typed for it.
  const sliver = BigInt(9_090);
  assert.equal(sharesNumber(sliver, DECIMALS, 'en'), '0');
  assert.deepEqual(checkShares('0', sliver, DECIMALS, 'en'), { ok: false, problem: 'not-positive' });
  assert.deepEqual(checkShares('0.0000001', sliver, DECIMALS, 'en'), { ok: false, problem: 'more-than-shares' });
});

test('every problem with a typed number has its own words in English and in Turkish', () => {
  for (const locale of BOTH) {
    assert.equal(typedProblemWords('more-than-wallet', locale), MESSAGES[locale]['pool.refusal.notEnoughTestMoney']);
    assert.equal(typedProblemWords('more-than-shares', locale), MESSAGES[locale]['pool.refusal.notEnoughShares']);
    for (const problem of ['empty', 'not-a-number', 'thousands', 'too-many-decimals', 'not-positive', 'too-large']) {
      const words = typedProblemWords(problem, locale);
      assert.equal(words, amountProblemWords(problem, locale), `${locale} ${problem}`);
      assert.ok(words.trim().length > 0 && !Object.hasOwn(MESSAGES.en, words), `${locale} ${problem}: ${words}`);
    }
  }
});

test('a problem with a typed number of shares speaks of shares, in English and in Turkish, never of an amount of money', () => {
  const keys = {
    empty: 'pool.shares.empty',
    'not-positive': 'pool.shares.notPositive',
    'not-a-number': 'pool.shares.format',
    thousands: 'pool.shares.format',
    'too-large': 'pool.refusal.notEnoughShares',
    'more-than-shares': 'pool.refusal.notEnoughShares',
  };
  for (const locale of BOTH) {
    for (const [problem, key] of Object.entries(keys)) {
      const words = sharesProblemWords(problem, locale);
      assert.equal(words, MESSAGES[locale][key], `${locale} ${problem}`);
      assert.ok(words.trim().length > 0 && !Object.hasOwn(MESSAGES.en, words), `${locale} ${problem}: ${words}`);
      assert.doesNotMatch(words, /amount|tutar/i, `${locale} ${problem}: ${words}`);
      assert.match(words, /share|pay/i, `${locale} ${problem}: ${words}`);
    }
    // The kit's line about decimals names no money, so shares use it as it is.
    assert.equal(sharesProblemWords('too-many-decimals', locale), amountProblemWords('too-many-decimals', locale));
    assert.doesNotMatch(sharesProblemWords('too-many-decimals', locale), /amount|tutar/i);
  }
  // Every number the shares box can be given reads in these words: what `checkShares` answers for each.
  const held = BigInt(60) * SHARE;
  const typed = { '': 'empty', '0': 'not-positive', ten: 'not-a-number', '1,000': 'thousands', '0.12345678': 'too-many-decimals', '1234567890123': 'too-large', '61': 'more-than-shares' };
  for (const [text, problem] of Object.entries(typed)) {
    assert.deepEqual(checkShares(text, held, DECIMALS, 'en'), { ok: false, problem }, text);
  }
});

test('the pool’s card follows the record and the reading: nothing is read before publishing, and each state is an ordinary one', () => {
  assert.deepEqual(poolCardView(false, null), { kind: 'not-published' });
  // A reading left from an earlier pool never shows on an unpublished one.
  assert.deepEqual(poolCardView(false, FACTS), { kind: 'not-published' });
  assert.deepEqual(poolCardView(true, null), { kind: 'reading' });
  assert.deepEqual(poolCardView(true, FACTS), { kind: 'shown', facts: FACTS, holders: 'savers', takesReward: true });
  // The test network was cleared: the contract is gone, which is not a failure.
  assert.deepEqual(poolCardView(true, { ok: false, reason: 'contract-not-found' }), { kind: 'gone' });
  for (const reason of ['contract-archived', 'unreachable', 'busy', 'unexpected-answer', 'no-such-call']) {
    const problem = { ok: false, reason };
    assert.deepEqual(poolCardView(true, problem), { kind: 'problem', problem }, reason);
  }
});

test('a pool nobody is in is told from one where test XLM stayed behind: no share unit at all, with and without a smallest part of test XLM', () => {
  const holders = (shares, money) => poolCardView(true, { ...FACTS, shares: BigInt(shares), money: BigInt(money) }).holders;
  assert.equal(holders(0, 0), 'nobody');
  // The contract's own tests hold this pool: the last saver left, one smallest part of test XLM stayed, and one share reads 2 test XLM.
  assert.equal(holders(0, 1), 'nobody-with-rest');
  assert.equal(holders(0, 1_000 * 10_000_000), 'nobody-with-rest');
  // One share unit is a saver, with test XLM in the pool or (as far as the page can tell) without.
  assert.equal(holders(1, 1), 'savers');
  assert.equal(holders(1, 0), 'savers');
});

test('the pool takes a reward from exactly one whole share in all: one share unit under it does not, and one over it does', () => {
  const takes = (shares, shareDecimals = DECIMALS) => takesReward({ ...FACTS, shares, shareDecimals });
  assert.equal(takes(SHARE), true);
  assert.equal(takes(SHARE - BigInt(1)), false);
  assert.equal(takes(SHARE + BigInt(1)), true);
  assert.equal(takes(BigInt(0)), false);
  // What ordinary use can leave behind: shares that show as 0, and the smallest put-in there is.
  assert.equal(takes(BigInt(9_090)), false);
  assert.equal(takes(SHOWN_PART), false);
  // The limit follows the share's own decimals.
  assert.equal(takes(XLM, 7), true);
  assert.equal(takes(XLM - BigInt(1), 7), false);
  // The card carries the answer to the owner's form.
  assert.equal(poolCardView(true, { ...FACTS, shares: SHARE }).takesReward, true);
  assert.equal(poolCardView(true, { ...FACTS, shares: SHARE - BigInt(1) }).takesReward, false);
});

test('the saver’s part waits for the pool, then shows the wallet’s shares and their worth', () => {
  const shown = poolCardView(true, FACTS);
  const known = saverState({ ok: true, shares: BigInt(60) * SHARE, worth: BigInt(659_999_999) });
  assert.deepEqual(known, { kind: 'known', shares: BigInt(60) * SHARE, worth: BigInt(659_999_999) });

  assert.deepEqual(saverView(poolCardView(false, null), known), { kind: 'waits-for-publish' });
  for (const reading of [null, { ok: false, reason: 'contract-not-found' }, { ok: false, reason: 'unreachable' }]) {
    assert.deepEqual(saverView(poolCardView(true, reading), known), { kind: 'waits-for-pool' });
  }
  assert.deepEqual(saverView(shown, { kind: 'reading' }), { kind: 'reading' });
  assert.deepEqual(saverView(shown, known), {
    kind: 'shown',
    shares: BigInt(60) * SHARE,
    worth: BigInt(659_999_999),
    shareDecimals: DECIMALS,
    takeOut: 'open',
  });
  const problem = { ok: false, reason: 'busy' };
  assert.deepEqual(saverState(problem), { kind: 'problem', problem });
  assert.deepEqual(saverView(shown, saverState(problem)), { kind: 'problem', problem });
});

test('the take-out form rests with no share unit and with shares worth nothing, and is open from one smallest part of test XLM', () => {
  assert.equal(takeOutState(BigInt(0), BigInt(0)), 'no-shares');
  // A sliver the pool would pay nothing for: every press would be refused, so the form rests and says why.
  assert.equal(takeOutState(BigInt(1), BigInt(0)), 'worth-nothing');
  assert.equal(takeOutState(BigInt(9_090), BigInt(0)), 'worth-nothing');
  assert.equal(takeOutState(SHOWN_PART - BigInt(1), BigInt(0)), 'worth-nothing');
  // Worth the smallest part of a test XLM: "Take out everything" pays it.
  assert.equal(takeOutState(SHOWN_PART, BigInt(1)), 'open');
  assert.equal(takeOutState(BigInt(1), BigInt(1)), 'open');
  assert.equal(takeOutState(BigInt(60) * SHARE, BigInt(659_999_999)), 'open');

  const shown = poolCardView(true, FACTS);
  assert.equal(saverView(shown, { kind: 'known', shares: BigInt(0), worth: BigInt(0) }).takeOut, 'no-shares');
  assert.equal(saverView(shown, { kind: 'known', shares: BigInt(9_090), worth: BigInt(0) }).takeOut, 'worth-nothing');
  assert.equal(saverView(shown, { kind: 'known', shares: SHOWN_PART, worth: BigInt(1) }).takeOut, 'open');
});

test('only the owner’s wallet is offered the reward, and only while the pool is shown', () => {
  const shown = poolCardView(true, FACTS);
  assert.equal(isOwner(shown, OWNER), true);
  assert.equal(isOwner(shown, SAVER), false);
  assert.equal(isOwner(shown, null), false);
  assert.equal(isOwner(shown, OWNER.toLowerCase()), false);
  assert.equal(isOwner(poolCardView(true, null), OWNER), false);
  assert.equal(isOwner(poolCardView(false, FACTS), OWNER), false);
  assert.equal(isOwner(poolCardView(true, { ok: false, reason: 'contract-not-found' }), OWNER), false);
});

test('the wallet’s test XLM is counted in its smallest part, and is not known while it is read', () => {
  assert.equal(heldTestMoney({ kind: 'funded', testMoney: '12.5000000' }), BigInt(125_000_000));
  assert.equal(heldTestMoney({ kind: 'funded', testMoney: '0.0000001' }), BigInt(1));
  assert.equal(heldTestMoney({ kind: 'not-funded' }), BigInt(0));
  assert.equal(heldTestMoney({ kind: 'reading' }), null);
  assert.equal(heldTestMoney({ kind: 'problem', reason: 'unreachable' }), null);
});

/** The message key each refusal number must read as. */
const REFUSAL_KEYS = Object.freeze({
  [POOL_REFUSALS.amountNotPositive]: 'pool.refusal.amountNotPositive',
  [POOL_REFUSALS.notEnoughTestMoney]: 'pool.refusal.notEnoughTestMoney',
  [POOL_REFUSALS.tooSmallForAShare]: 'pool.refusal.tooSmallForAShare',
  [POOL_REFUSALS.notEnoughShares]: 'pool.refusal.notEnoughShares',
  [POOL_REFUSALS.tooSmallToPay]: 'pool.refusal.tooSmallToPay',
  [POOL_REFUSALS.lessThanOneShare]: 'pool.refusal.lessThanOneShare',
  [TEST_MONEY_NOT_ENOUGH]: 'pool.refusal.walletKeepsSome',
});

test('each refusal number of the contract, and the test money’s 10, has its own words in English and in Turkish', () => {
  assert.deepEqual(Object.keys(REFUSAL_KEYS).map(Number).sort((a, b) => a - b), [10, 900, 901, 902, 903, 904, 905]);
  for (const locale of BOTH) {
    const said = new Set();
    for (const [code, key] of Object.entries(REFUSAL_KEYS)) {
      const words = poolProblemWords({ ok: false, reason: 'call-refused', code: Number(code) }, locale);
      assert.equal(words, MESSAGES[locale][key], `${locale} ${code}`);
      assert.notEqual(words, problemWords('call-refused', locale), `${locale} ${code} reads as the general refusal`);
      said.add(words);
    }
    assert.equal(said.size, Object.keys(REFUSAL_KEYS).length, `${locale}: two numbers share one line`);
  }
});

test('a number the page does not know, or no number, reads as the kit’s general refusal: one on each side of 900 to 905', () => {
  for (const locale of BOTH) {
    for (const code of [899, 906, 907, 9, 11, 0, undefined]) {
      const problem = code === undefined ? { ok: false, reason: 'call-refused' } : { ok: false, reason: 'call-refused', code };
      assert.equal(poolProblemWords(problem, locale), problemWords('call-refused', locale), `${locale} ${code}`);
    }
  }
});

test('every other reason reads in the kit’s words, whatever number travels with it', () => {
  for (const locale of BOTH) {
    for (const reason of ['contract-not-found', 'contract-archived', 'needs-another-signature', 'declined', 'wrong-account', 'still-pending', 'not-funded']) {
      assert.equal(poolProblemWords({ ok: false, reason }, locale), problemWords(reason, locale), `${locale} ${reason}`);
    }
    assert.equal(poolProblemWords({ ok: false, reason: 'declined', code: 901 }, locale), problemWords('declined', locale));
  }
});

const HASH = 'ab'.repeat(32);

test('a change that went through says so with its own words; one that may still go through is a status, not a failure', () => {
  for (const locale of BOTH) {
    assert.deepEqual(changeOutcome({ ok: true, hash: HASH }, 'done words', locale), { look: 'done', words: 'done words', hash: HASH });
    assert.deepEqual(changeOutcome({ ok: false, reason: 'still-pending', hash: HASH }, 'done words', locale), {
      look: 'pending',
      words: problemWords('still-pending', locale),
      hash: HASH,
    });
    assert.deepEqual(changeOutcome({ ok: false, reason: 'call-refused', code: 902, hash: null }, 'done words', locale), {
      look: 'failed',
      words: MESSAGES[locale]['pool.refusal.tooSmallForAShare'],
      hash: null,
    });
    assert.deepEqual(changeOutcome({ ok: false, reason: 'declined', hash: null }, 'done words', locale), {
      look: 'failed',
      words: problemWords('declined', locale),
      hash: null,
    });
  }
});

test('the typed number is cleared after a change that went through or still may, and kept after one that did not', () => {
  assert.equal(clearsTyped({ ok: true, hash: HASH }), true);
  assert.equal(clearsTyped({ ok: false, reason: 'still-pending', hash: HASH }), true);
  assert.equal(clearsTyped({ ok: false, reason: 'declined', hash: null }), false);
  assert.equal(clearsTyped({ ok: false, reason: 'call-refused', code: 901, hash: null }), false);
});
