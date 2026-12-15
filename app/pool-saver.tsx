'use client';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { PutInForm, TakeOutForm } from './pool-forms.tsx';
import { poolProblemWords, sharesNumber, testMoneyWords } from './pool-text.ts';
import type { SaverView } from './pool-view.ts';

/**
 * The connected wallet's part of the pool, drawn inside the wallet card: its
 * shares, what they are worth now, and the two forms a saver uses.
 *
 * Before the pool is published, or while it cannot be read, this part only
 * says what it waits for. The forms need test XLM in the wallet, for the
 * amount and for the network's small fee, so they are drawn only for a wallet
 * that has some (`funded`); the wallet card above offers free test XLM.
 */
export function SaverPart(props: {
  readonly view: SaverView;
  readonly locale: Locale;
  /** The published pool's address; `null` before it is published. */
  readonly contractId: string | null;
  readonly wallet: string;
  /** Whether the wallet holds test XLM. */
  readonly funded: boolean;
  /** The wallet's test XLM, when it is known. */
  readonly held: bigint | null;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onChanged: () => void;
  /** Reads this wallet's shares again, on a press, with the last figures left on screen meanwhile. */
  readonly onReadAgain: () => void;
  /** Reads this wallet's shares again after a reading that failed: this part says "Reading…" meanwhile. */
  readonly onTryAgain: () => void;
}) {
  const { view, locale, contractId } = props;

  if (view.kind === 'waits-for-publish') return <p className="pool-note">{t('pool.yours.waitsForPublish', locale)}</p>;
  if (view.kind === 'waits-for-pool') return <p className="pool-note">{t('pool.yours.waitsForPool', locale)}</p>;
  if (view.kind === 'reading') {
    return (
      <p className="pool-status" role="status">
        {t('pool.yours.reading', locale)}
      </p>
    );
  }
  if (view.kind === 'problem') {
    return (
      <div className="pool-note" data-tone="refused">
        <p className="m-0 text-sm text-destructive" role="alert">
          {poolProblemWords(view.problem, locale)}
        </p>
        <Button onClick={props.onTryAgain} variant="outline">
          {t('wallet.tryAgain', locale)}
        </Button>
      </div>
    );
  }

  const forms = { busy: props.busy, locale, onBusy: props.onBusy, onChanged: props.onChanged, wallet: props.wallet };
  return (
    <div className="pool-saver">
      <section className="pool-yours">
        <h3 className="pool-part-title">{t('pool.yours.title', locale)}</h3>
        <dl className="pool-figures">
          <dt>{t('pool.yours.shares', locale)}</dt>
          <dd>{sharesNumber(view.shares, view.shareDecimals, locale)}</dd>
          <dt>{t('pool.yours.worth', locale)}</dt>
          <dd>{testMoneyWords(view.worth, locale)}</dd>
        </dl>
        <Button className="pool-quiet-action" disabled={props.busy} onClick={props.onReadAgain} size="sm" variant="outline">
          {t('pool.readAgain', locale)}
        </Button>
      </section>

      {props.funded && contractId !== null ? (
        <>
          <PutInForm {...forms} contractId={contractId} held={props.held} />
          <TakeOutForm {...forms} contractId={contractId} shareDecimals={view.shareDecimals} shares={view.shares} state={view.takeOut} />
        </>
      ) : null}
    </div>
  );
}
