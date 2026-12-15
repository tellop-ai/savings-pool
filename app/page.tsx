import { getLocale } from '../lib/i18n/index.js';
import { loadContractRecord } from '../lib/stellar/server.ts';

import { PoolFirstPage } from './pool-first-page.tsx';

/**
 * The first page: a savings pool on Stellar's test network. What it draws,
 * and in which order, is `pool-first-page.tsx`.
 *
 * Whether the pool is published is its record, which Tellop writes when the
 * person publishes the contract. This page reads the record on every request
 * (never imports it: it is not there until then) and hands only the pool's
 * address down, or `null`. The server reaches no network: the browser reads
 * the pool once as the page loads (`pool-area.tsx`).
 */
export const dynamic = 'force-dynamic';

export default async function Page() {
  const locale = getLocale();
  const record = await loadContractRecord('pool');
  const contractId = record.published ? record.contractId : null;

  return <PoolFirstPage contractId={contractId} locale={locale} />;
}
