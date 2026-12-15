import { Badge } from '@/components/ui/badge';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { TEST_MONEY_CONTRACT } from '../lib/stellar/deployment.ts';

import { PoolArea } from './pool-area.tsx';
import { PoolExample, REAL_ONE_SHARE_AFTER, exampleMoments } from './pool-example.tsx';
import { testMoneyWords } from './pool-text.ts';

/**
 * The first page's frame: everything the first page draws, in its order.
 * `app/page.tsx` finds out whether the pool is published and which language
 * the app speaks, and hands both here; the checks in `tests/` draw this frame
 * both ways.
 *
 * The first screen is the opening words beside a tank (`pool-gauge.tsx`).
 * Before the pool is published (`contractId` is `null`) that tank is the
 * example of what a reward does (numbers written in the app, so it shows with
 * no wallet and no published pool), and the card that says how to publish
 * follows it. Once the pool is published the tank is the pool's own, and the
 * example moves below the working part. The three steps of "How it works"
 * close the page, with the line that ties the example's clean figure to what
 * a published pool answers.
 *
 * Where each part stands at each width is decided in `globals.css`
 * (`.pool-page`), from `data-pool` on the outermost element.
 *
 * `data-tellop-app-marker` is what Tellop looks for to know that the page has
 * really drawn. Keep it on the outermost element of the first page.
 *
 * The test money's address is handed down from the kit's own constant, for
 * the card that says what to fill in before publishing (`publish-guide.tsx`).
 */

const STEPS = [
  { title: 'pool.how.putInTitle', words: 'pool.how.putIn' },
  { title: 'pool.how.rewardTitle', words: 'pool.how.reward' },
  { title: 'pool.how.takeOutTitle', words: 'pool.how.takeOut' },
] as const;

export function PoolFirstPage(props: {
  /** The published pool's address, or `null` before the person publishes it. */
  readonly contractId: string | null;
  readonly locale: Locale;
}) {
  const { contractId, locale } = props;
  const published = contractId !== null;
  const example = exampleMoments();

  return (
    <main className="pool-page" data-pool={published ? 'published' : 'waiting'} data-tellop-app-marker="ok">
      <header className="pool-opening">
        <p className="pool-opening-network">
          <Badge variant="secondary">{t('stellar.testNetwork', locale)}</Badge>
          <span>{t('stellar.testMoneyApp', locale)}</span>
        </p>
        <h1 className="pool-title">{t('app.title', locale)}</h1>
        <p className="pool-lead">{t('app.tagline', locale)}</p>
        <p className="pool-intro">{t('pool.intro', locale)}</p>
      </header>

      {published ? null : <PoolExample locale={locale} />}

      <PoolArea contractId={contractId} locale={locale} testMoneyContract={TEST_MONEY_CONTRACT} />

      {published ? <PoolExample locale={locale} /> : null}

      <section aria-labelledby="pool-how-title" className="pool-how">
        <h2 className="pool-card-heading" id="pool-how-title">
          {t('pool.how.title', locale)}
        </h2>
        <ol className="pool-steps">
          {STEPS.map((step) => (
            <li className="pool-step" key={step.title}>
              <p className="pool-step-title">{t(step.title, locale)}</p>
              <p className="pool-step-words">{t(step.words, locale)}</p>
            </li>
          ))}
        </ol>
        <div className="pool-how-notes">
          <p className="pool-small">{t('pool.how.builtOn', locale)}</p>
          <p className="pool-small">
            {t('pool.how.rounding', locale, {
              example: testMoneyWords(example.after.oneShare, locale),
              real: testMoneyWords(REAL_ONE_SHARE_AFTER, locale),
            })}
          </p>
        </div>
      </section>
    </main>
  );
}
