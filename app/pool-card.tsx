'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { PoolGauge } from './pool-gauge.tsx';
import type { GaugePart } from './pool-gauge.tsx';
import { GAUGE_WHOLE, gaugeView } from './pool-gauge-scale.ts';
import { poolProblemWords, sharesNumber, testMoneyWords } from './pool-text.ts';
import type { PoolCardView } from './pool-view.ts';
import { PublishGuide } from './publish-guide.tsx';
import { shortAddress } from './wallet-card.tsx';

/**
 * The pool's card: what one share is worth now, the pool as a tank
 * (`pool-gauge.tsx`), the test XLM the pool holds and the shares in all, read
 * from the published contract.
 *
 * Each other state is an ordinary one, in words: not published yet (with what
 * to fill in, `publish-guide.tsx`), being read, cleared with the test network
 * (publish again), or a reading that failed (try again). The figures are read
 * again only on a press, or once after a change that went through.
 *
 * A pool that nobody is in says so under its figures. When test XLM stayed in
 * it all the same (`nobody-with-rest`), the card says why one share is then
 * not worth 1 test XLM: that rest sets the value the next shares start at.
 */

/**
 * The tank's columns. With a connected wallet whose shares are known, its part
 * comes first in the second mark and the other savers follow; otherwise all
 * the savers are one column. A wallet that holds every share is the only
 * column. A pool with no shares has no water.
 *
 * The row under the tank that says what each colour means is drawn from this
 * same list, so it never names a column that is not there.
 */
function tankParts(filled: boolean, yours: number | null): readonly GaugePart[] {
  if (!filled) return [];
  if (yours === null || yours <= 0) return [{ mark: 'one', width: GAUGE_WHOLE }];
  if (yours >= GAUGE_WHOLE) return [{ mark: 'yours', width: GAUGE_WHOLE }];
  return [
    { mark: 'yours', width: yours },
    { mark: 'one', width: GAUGE_WHOLE - yours },
  ];
}

/** What a column of the pool's tank is called in the row under it. */
function partWords(part: GaugePart, parts: readonly GaugePart[], locale: Locale): string {
  if (part.mark === 'yours') return t('pool.gauge.yours', locale);
  return parts.some((other) => other.mark === 'yours') ? t('pool.gauge.others', locale) : t('pool.gauge.savers', locale);
}

export function PoolCard(props: {
  readonly card: PoolCardView;
  readonly locale: Locale;
  /** The test money's address on the test network, from the kit's own constant. */
  readonly testMoneyContract: string;
  readonly busy: boolean;
  readonly onReadAgain: () => void;
  /** The connected wallet's share units, when they are known: drawn as that wallet's part of the tank. */
  readonly yourShares?: bigint | null;
}) {
  const { card, locale } = props;
  const gauge = card.kind === 'shown' ? gaugeView(card.facts.oneShareWorth, card.facts.shares, props.yourShares ?? null) : null;
  const parts = gauge === null ? [] : tankParts(gauge.filled, gauge.yours);
  return (
    <Card className="pool-card pool-pool">
      <CardHeader>
        <CardTitle>
          <h2 className="pool-card-heading">
            {card.kind === 'not-published' ? t('pool.setup.title', locale) : t('pool.card.title', locale)}
          </h2>
        </CardTitle>
        {card.kind === 'shown' ? (
          <CardDescription>{t('pool.card.share', locale, { name: card.facts.shareName, symbol: card.facts.shareSymbol })}</CardDescription>
        ) : null}
      </CardHeader>
      <CardContent className="pool-card-body">
        {card.kind === 'not-published' ? <PublishGuide locale={locale} testMoneyContract={props.testMoneyContract} /> : null}

        {card.kind === 'reading' ? (
          <>
            <PoolGauge level={0} parts={[]} start={0} />
            <p className="pool-status" role="status">
              {t('pool.card.reading', locale)}
            </p>
          </>
        ) : null}

        {/* A pool that is gone or cannot be read keeps the tank's place, with no water in it. */}
        {card.kind === 'gone' || card.kind === 'problem' ? <PoolGauge level={0} parts={[]} start={0} /> : null}

        {card.kind === 'gone' ? (
          <div className="pool-note" data-tone="waits">
            <p className="m-0">{t('pool.card.gone', locale)}</p>
            <Button onClick={props.onReadAgain} variant="outline">
              {t('wallet.checkAgain', locale)}
            </Button>
          </div>
        ) : null}

        {card.kind === 'problem' ? (
          <div className="pool-note" data-tone="refused">
            <p className="m-0 text-sm text-destructive" role="alert">
              {poolProblemWords(card.problem, locale)}
            </p>
            <Button onClick={props.onReadAgain} variant="outline">
              {t('wallet.tryAgain', locale)}
            </Button>
          </div>
        ) : null}

        {card.kind === 'shown' && gauge !== null ? (
          <>
            <p className="pool-worth" data-size="main">
              <span className="pool-worth-label">{t('pool.oneShare', locale)}</span>{' '}
              <span className="pool-worth-number">{testMoneyWords(card.facts.oneShareWorth, locale)}</span>
            </p>
            <PoolGauge level={gauge.level} parts={parts} start={gauge.start} />
            {/* What the tank's marks mean, one entry for each column it draws, and what the tank measures. */}
            <ul className="pool-gauge-key">
              {parts.map((part) => (
                <li key={part.mark}>
                  <span aria-hidden="true" className="pool-swatch" data-saver={part.mark} />
                  {partWords(part, parts, locale)}
                </li>
              ))}
              <li>
                <span aria-hidden="true" className="pool-swatch" data-saver="start" />
                {t('pool.gauge.start', locale)}
              </li>
              <li>{t('pool.gauge.axes', locale, { top: testMoneyWords(gauge.top, locale) })}</li>
            </ul>
            <dl className="pool-figures">
              <dt>{t('pool.inPool', locale)}</dt>
              <dd>{testMoneyWords(card.facts.money, locale)}</dd>
              <dt>{t('pool.sharesInAll', locale)}</dt>
              <dd>{sharesNumber(card.facts.shares, card.facts.shareDecimals, locale)}</dd>
              <dt>{t('pool.card.owner', locale)}</dt>
              <dd title={card.facts.owner}>{shortAddress(card.facts.owner)}</dd>
            </dl>
            {card.holders === 'nobody' ? <p className="pool-note">{t('pool.card.empty', locale)}</p> : null}
            {card.holders === 'nobody-with-rest' ? (
              <p className="pool-note">{t('pool.card.rest', locale, { rest: testMoneyWords(card.facts.money, locale) })}</p>
            ) : null}
            <div className="pool-card-foot">
              <Button className="pool-quiet-action" disabled={props.busy} onClick={props.onReadAgain} size="sm" variant="outline">
                {t('pool.readAgain', locale)}
              </Button>
              <p className="pool-small">{t('pool.card.rounding', locale)}</p>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
