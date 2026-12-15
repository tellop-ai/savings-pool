'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

import { RewardForm } from './pool-forms.tsx';

/**
 * The owner's card, drawn only while the connected wallet is the pool's owner:
 * the wallet named as `owner` when the pool was published. It holds the one
 * act that only the owner has, adding a reward.
 *
 * A reward needs test XLM in the owner's wallet, so the form is drawn only for
 * a wallet that has some (`funded`). Until then the card says so in one line;
 * the wallet card offers free test XLM.
 */
export function OwnerCard(props: {
  readonly locale: Locale;
  readonly contractId: string;
  /** The connected wallet, which is the owner. */
  readonly wallet: string;
  readonly funded: boolean;
  /** The owner's test XLM, when it is known. */
  readonly held: bigint | null;
  /** Whether the savers hold at least one whole share in all: below that the pool takes no reward. */
  readonly poolTakesReward: boolean;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onChanged: () => void;
}) {
  const { locale } = props;
  return (
    <Card className="pool-card pool-owner">
      <CardHeader>
        <CardTitle>
          <h2 className="pool-card-heading">{t('pool.owner.title', locale)}</h2>
        </CardTitle>
        <CardDescription>{t('pool.owner.intro', locale)}</CardDescription>
      </CardHeader>
      {props.funded ? (
        <CardContent>
          <RewardForm
            busy={props.busy}
            contractId={props.contractId}
            held={props.held}
            locale={locale}
            onBusy={props.onBusy}
            onChanged={props.onChanged}
            poolTakesReward={props.poolTakesReward}
            wallet={props.wallet}
          />
        </CardContent>
      ) : (
        <CardContent>
          <p className="pool-note">{t('pool.owner.needsTestMoney', locale)}</p>
        </CardContent>
      )}
    </Card>
  );
}
