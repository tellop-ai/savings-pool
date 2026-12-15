import { ArrowRight, ArrowUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { STROOPS_PER_UNIT } from '../lib/stellar/network.ts';

import { PoolGauge } from './pool-gauge.tsx';
import { gaugeTop, thousandths } from './pool-gauge-scale.ts';
import { sharesNumber, testMoneyWords } from './pool-text.ts';

/**
 * The example view: what a reward does, with numbers that are written here
 * and never read from the network, so it shows in Tellop's preview too, with
 * no wallet and no published pool. It is marked as an example.
 *
 * Two savers put in 60 and 40 test XLM and hold 60 and 40 shares. The owner
 * adds a reward of 10 test XLM. Nobody's shares change; one share goes from
 * 1 to 1.1 test XLM, so the two savers' shares are worth 66 and 44.
 *
 * Each moment is drawn as a tank (`pool-gauge.tsx`): the two savers' columns
 * keep their widths, and the water stands higher after the reward. Both tanks
 * are measured against the same top, so the two heights can be compared. The
 * second moment says how much one share rose, and one row under the pair says
 * what a tank's marks, its width and its height mean.
 *
 * The line that ties the example's clean 1.1 to what a published pool answers
 * (`REAL_ONE_SHARE_AFTER`) is written at the end of "How it works"
 * (`pool-first-page.tsx`).
 */

/** What each saver put in, in whole test XLM. In a new pool one test XLM makes one share. */
const PUT_INS = Object.freeze([60, 40]);

/** The reward the owner adds, in whole test XLM. */
const REWARD = 10;

/**
 * What the published pool answers for one share after the same reward, in the
 * smallest part of a test XLM: it rounds every sum down, in its own favour
 * (the contract's own tests hold this figure).
 */
export const REAL_ONE_SHARE_AFTER = BigInt(10_999_999);

/** One moment of the example. Test XLM in its smallest part; shares in ten-millionths of a share. */
export type ExampleMoment = {
  readonly money: bigint;
  readonly shares: bigint;
  readonly oneShare: bigint;
  readonly savers: readonly { readonly shares: bigint; readonly worth: bigint }[];
};

function momentWith(money: bigint): ExampleMoment {
  const savers = PUT_INS.map((putIn) => BigInt(putIn) * STROOPS_PER_UNIT);
  const shares = savers.reduce((sum, held) => sum + held, BigInt(0));
  return {
    money,
    shares,
    oneShare: (money * STROOPS_PER_UNIT) / shares,
    savers: savers.map((held) => ({ shares: held, worth: (held * money) / shares })),
  };
}

/** The example before and after the reward. A reward adds test XLM and no share. */
export function exampleMoments(): { readonly before: ExampleMoment; readonly after: ExampleMoment; readonly reward: bigint } {
  const paidIn = PUT_INS.reduce((sum, putIn) => sum + BigInt(putIn), BigInt(0));
  const reward = BigInt(REWARD) * STROOPS_PER_UNIT;
  const before = paidIn * STROOPS_PER_UNIT;
  return { before: momentWith(before), after: momentWith(before + reward), reward };
}

/** The example's shares are counted in ten-millionths, so they have 7 decimals. */
const EXAMPLE_SHARE_DECIMALS = 7;

const SAVER_NAMES = ['pool.example.saverOne', 'pool.example.saverTwo'] as const;
const SAVER_MARKS = ['one', 'two'] as const;

function Moment(props: {
  readonly moment: ExampleMoment;
  readonly stage: 'before' | 'after';
  readonly title: string;
  /** The value of one share that the top of both tanks stands for. */
  readonly top: bigint;
  /** How much one share rose since the moment before, when this moment has one before it. */
  readonly rise?: bigint;
  readonly locale: Locale;
}) {
  const { moment, locale } = props;
  return (
    <div className="pool-moment" data-stage={props.stage}>
      <h3 className="pool-part-title">{props.title}</h3>
      <p className="pool-worth">
        <span className="pool-worth-label">{t('pool.oneShare', locale)}</span>{' '}
        <span className="pool-worth-number">{testMoneyWords(moment.oneShare, locale)}</span>
        {props.rise === undefined ? null : (
          <>
            {' '}
            {/* How much it rose: a plus sign before the amount, the same in every language. */}
            <span className="pool-rise">
              <ArrowUp aria-hidden="true" />+{testMoneyWords(props.rise, locale)}
            </span>
          </>
        )}
      </p>
      {/* The pool as a tank: each saver's column keeps its width, and the water stands as high as one share is worth. */}
      <PoolGauge
        level={thousandths(moment.oneShare, props.top)}
        parts={moment.savers.map((saver, at) => ({ mark: SAVER_MARKS[at], width: thousandths(saver.shares, moment.shares) }))}
        reward={props.stage === 'after'}
        start={thousandths(STROOPS_PER_UNIT, props.top)}
      />
      <dl className="pool-figures">
        <dt>{t('pool.inPool', locale)}</dt>
        <dd>{testMoneyWords(moment.money, locale)}</dd>
        <dt>{t('pool.sharesInAll', locale)}</dt>
        <dd>{sharesNumber(moment.shares, EXAMPLE_SHARE_DECIMALS, locale)}</dd>
      </dl>
      <ul className="pool-example-savers">
        {moment.savers.map((saver, at) => (
          <li key={SAVER_NAMES[at]}>
            <span aria-hidden="true" className="pool-swatch" data-saver={SAVER_MARKS[at]} />
            <span>
              {t('pool.example.saverLine', locale, {
                name: t(SAVER_NAMES[at], locale),
                shares: sharesNumber(saver.shares, EXAMPLE_SHARE_DECIMALS, locale),
                amount: testMoneyWords(saver.worth, locale),
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PoolExample({ locale }: { readonly locale: Locale }) {
  const { before, after, reward } = exampleMoments();
  // One top for both tanks, taken from the higher water.
  const top = gaugeTop(after.oneShare);
  return (
    <Card className="pool-card pool-example">
      <CardHeader>
        <CardTitle>
          <h2 className="pool-card-heading">{t('pool.example.title', locale)}</h2>
        </CardTitle>
        <CardDescription>{t('pool.example.note', locale)}</CardDescription>
        <CardAction>
          <Badge variant="secondary">{t('pool.example.badge', locale)}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="pool-example-body">
        <div className="pool-moments">
          <Moment locale={locale} moment={before} stage="before" title={t('pool.example.before', locale)} top={top} />
          <ArrowRight aria-hidden="true" className="pool-moments-arrow" />
          <Moment
            locale={locale}
            moment={after}
            rise={after.oneShare - before.oneShare}
            stage="after"
            title={t('pool.example.after', locale, { amount: testMoneyWords(reward, locale) })}
            top={top}
          />
        </div>
        {/* What the two tanks' marks mean, and what a tank measures. */}
        <ul className="pool-gauge-key">
          <li>
            <span aria-hidden="true" className="pool-swatch" data-saver="start" />
            {t('pool.gauge.start', locale)}
          </li>
          <li>
            <span aria-hidden="true" className="pool-swatch" data-saver="reward" />
            {t('pool.gauge.reward', locale)}
          </li>
          <li>{t('pool.gauge.axes', locale, { top: testMoneyWords(top, locale) })}</li>
        </ul>
        <p className="pool-example-lesson">{t('pool.example.lesson', locale)}</p>
      </CardContent>
    </Card>
  );
}
