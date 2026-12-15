'use client';

import { Copy } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';

/**
 * What the pool's card says before the pool is published: where to publish it,
 * and what goes into each of the four values the contract is published with.
 *
 * The person fills the values in on Tellop's Stellar page. That page names a
 * value by its key in `stellar/contracts/pool.values.json`, written as words:
 * a space for each `_` and a capital first letter, the same in every language
 * (as `ticket_price` would read "Ticket price"). The four `pool.setup.value…`
 * words hold those names, in the contract's own order, so that the person
 * finds here the label they see there. A value renamed in the contract needs
 * its word changed too; `tests/pool-page.test.mjs` holds the two together.
 *
 * Each value is one row: its number (written by the stylesheet), its name as
 * a small heading, then what to give. Only "Copy the address" is a control,
 * and only it looks like one.
 *
 * The test money's address is handed down from the kit's own constant
 * (`app/page.tsx`), never typed here, and shown whole for copying.
 */
export function PublishGuide({ locale, testMoneyContract }: { readonly locale: Locale; readonly testMoneyContract: string }) {
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null);

  const copy = async () => {
    setCopied(null);
    try {
      await navigator.clipboard.writeText(testMoneyContract);
      setCopied('copied');
    } catch {
      // A place that does not allow copying: the address stays on screen to select by hand.
      setCopied('failed');
    }
  };

  return (
    <div className="pool-guide">
      <p className="pool-guide-intro">{t('pool.setup.intro', locale)}</p>
      <ol className="pool-guide-values">
        <li>
          <h3 className="pool-guide-name">{t('pool.setup.valueOwner', locale)}</h3>
          <p className="pool-guide-words">{t('pool.setup.owner', locale)}</p>
        </li>
        <li>
          <h3 className="pool-guide-name">{t('pool.setup.valueMoney', locale)}</h3>
          <p className="pool-guide-words">{t('pool.setup.money', locale)}</p>
          <div className="pool-guide-copy">
            <p className="pool-address">{testMoneyContract}</p>
            <Button className="pool-quiet-action" onClick={() => void copy()} size="sm" variant="outline">
              <Copy aria-hidden="true" data-icon="inline-start" />
              {t('pool.setup.copy', locale)}
            </Button>
            <div role="status">
              {copied === 'copied' ? <p className="m-0 text-sm">{t('pool.setup.copied', locale)}</p> : null}
              {copied === 'failed' ? <p className="m-0 text-sm">{t('pool.setup.copyFailed', locale)}</p> : null}
            </div>
          </div>
        </li>
        <li>
          <h3 className="pool-guide-name">{t('pool.setup.valueShareName', locale)}</h3>
          <p className="pool-guide-words">{t('pool.setup.shareName', locale)}</p>
        </li>
        <li>
          <h3 className="pool-guide-name">{t('pool.setup.valueShareSymbol', locale)}</h3>
          <p className="pool-guide-words">{t('pool.setup.shareSymbol', locale)}</p>
        </li>
      </ol>
      <p className="pool-small">{t('pool.setup.after', locale)}</p>
    </div>
  );
}
