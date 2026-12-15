/**
 * The sums behind the pool gauge (`pool-gauge.tsx`): how high the water
 * stands and how wide each saver's column is.
 *
 * The tank is as wide as the shares in all and its water stands as high as
 * one share is worth. So a reward lifts the water, and nobody's width changes.
 *
 * Everything here is for drawing only. The figures a person reads are written
 * beside the tank from the exact numbers (`pool-text.ts`), never from these.
 *
 * Pure, with no network: the page and the checks in `tests/` call the same code.
 */

import { STROOPS_PER_UNIT } from '../lib/stellar/network.ts';

/** The gauge counts in thousandths: of the tank's height, and of its width. */
export const GAUGE_WHOLE = 1000;

/** The lowest top a tank has, in the smallest part of a test XLM: one and a half test XLM. */
const FIRST_TOP = (BigInt(3) * STROOPS_PER_UNIT) / BigInt(2);

/**
 * The value of one share that the top of the tank stands for, in the smallest
 * part of a test XLM.
 *
 * It starts at 1.5 test XLM, so the water of a new pool (1 test XLM a share)
 * stands at two thirds. It doubles whenever the water would pass nine tenths
 * of it: the water always has room to rise, and the scale changes seldom.
 */
export function gaugeTop(oneShareWorth: bigint): bigint {
  let top = FIRST_TOP;
  while (oneShareWorth * BigInt(10) > top * BigInt(9)) top *= BigInt(2);
  return top;
}

/** `part` of `whole` in thousandths, cut, and never more than all of it; 0 when there is no whole. */
export function thousandths(part: bigint, whole: bigint): number {
  if (whole <= BigInt(0) || part <= BigInt(0)) return 0;
  const cut = (part * BigInt(GAUGE_WHOLE)) / whole;
  return cut >= BigInt(GAUGE_WHOLE) ? GAUGE_WHOLE : Number(cut);
}

/**
 * The narrowest a column that is there is drawn, in thousandths of the tank's
 * width. A wallet that holds a very small part of a large pool would get a
 * column thinner than the eye can see, so its column is drawn this wide (and
 * the other savers' column is never squeezed thinner than this either).
 */
const NARROWEST = 12;

/** The connected wallet's part of the tank's width, in thousandths: none with no shares, all of it with every share. */
function yourWidth(yourShares: bigint, shares: bigint): number {
  if (yourShares <= BigInt(0) || shares <= BigInt(0)) return 0;
  if (yourShares >= shares) return GAUGE_WHOLE;
  return Math.min(GAUGE_WHOLE - NARROWEST, Math.max(NARROWEST, thousandths(yourShares, shares)));
}

/** What a pool's tank draws. */
export type GaugeView = {
  /** The value of one share that the top of the tank stands for, in the smallest part of a test XLM: written in words under the tank. */
  readonly top: bigint;
  /** How high the water stands, in thousandths of the tank's height. */
  readonly level: number;
  /** Where 1 test XLM a share stands (the value a new pool starts at), in thousandths of the height. */
  readonly start: number;
  /** Whether anybody holds a share: a pool with no shares has no water to show. */
  readonly filled: boolean;
  /** The connected wallet's part of the tank's width, in thousandths; `null` while no wallet's shares are known. */
  readonly yours: number | null;
};

/**
 * The tank for a pool where one share is worth `oneShareWorth` and the savers
 * hold `shares` share units in all, `yourShares` of them in the connected
 * wallet (`null` while that is not known).
 */
export function gaugeView(oneShareWorth: bigint, shares: bigint, yourShares: bigint | null): GaugeView {
  const top = gaugeTop(oneShareWorth);
  return {
    top,
    level: thousandths(oneShareWorth, top),
    start: thousandths(STROOPS_PER_UNIT, top),
    filled: shares > BigInt(0),
    yours: yourShares === null ? null : yourWidth(yourShares, shares),
  };
}
