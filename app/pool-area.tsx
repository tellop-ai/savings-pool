'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { readPool, readSaver } from '../lib/stellar/pool.ts';
import type { PoolProblem, PoolReading } from '../lib/stellar/pool.ts';

import { PoolCard } from './pool-card.tsx';
import { OwnerCard } from './pool-owner.tsx';
import { SaverPart } from './pool-saver.tsx';
import { heldTestMoney, isOwner, poolCardView, saverState, saverView } from './pool-view.ts';
import type { SaverState } from './pool-view.ts';
import { WalletCard, useWallet } from './wallet-card.tsx';

/**
 * The working part of the page: the pool's card, the wallet card with the
 * saver's part inside it, and the owner's card for the owner's wallet.
 *
 * What each part shows is decided in `pool-view.ts`; this file finds things
 * out and hands them down. `contractId` is the published pool's address, or
 * `null` before the person publishes it.
 *
 * The rules that keep the page working inside Tellop, where the app is checked
 * in a browser with no wallet at all (`AGENTS.md`, rule 3 and section 11):
 *  - As the page loads, the only network question is the published pool's own
 *    reading, one read. Looking for Varial only asks the browser.
 *  - A wallet's test XLM and its shares wait until the person connects it, and
 *    everything else waits for a press.
 *  - After a change that went through, each figure is read again once. Nothing
 *    is asked on a timer.
 */

const UNEXPECTED: PoolProblem = Object.freeze({ ok: false, reason: 'unexpected-answer' });

/** The first reading of each published pool, shared: React draws a page twice while an app is made, and one read serves both. */
const firstReadings = new Map<string, Promise<PoolReading>>();

function readPoolShared(contractId: string): Promise<PoolReading> {
  const underway = firstReadings.get(contractId);
  if (underway !== undefined) return underway;
  const reading = readPool(contractId)
    .catch((): PoolReading => UNEXPECTED)
    .then((answer) => {
      firstReadings.delete(contractId);
      return answer;
    });
  firstReadings.set(contractId, reading);
  return reading;
}

/** One wallet's shares as far as they are read; `wallet` says whose they are, so another wallet's never show. */
type SaverHeld = { readonly wallet: string | null; readonly state: SaverState };

const SAVER_READING: SaverState = Object.freeze({ kind: 'reading' });

export function PoolArea(props: {
  readonly locale: Locale;
  readonly contractId: string | null;
  /** The test money's address on the test network, handed down from the kit's own constant. */
  readonly testMoneyContract: string;
}) {
  const { locale, contractId } = props;
  const hold = useWallet(locale);
  const [reading, setReading] = useState<PoolReading | null>(null);
  const [saver, setSaver] = useState<SaverHeld>({ wallet: null, state: SAVER_READING });
  const poolTurn = useRef(0);
  const saverTurn = useRef(0);

  /** Reads the pool once; `keep` leaves the last figures on screen meanwhile. */
  const readPoolNow = useCallback(
    (keep: boolean) => {
      if (contractId === null) return;
      poolTurn.current += 1;
      const turn = poolTurn.current;
      if (!keep) setReading(null);
      void readPoolShared(contractId).then((answer) => {
        if (turn === poolTurn.current) setReading(answer);
      });
    },
    [contractId],
  );

  useEffect(() => {
    readPoolNow(false);
  }, [readPoolNow]);

  /** Reads `wallet`'s shares once; `keep` leaves the last figures on screen meanwhile. */
  const readSaverNow = useCallback(
    (wallet: string, keep: boolean) => {
      if (contractId === null) return;
      saverTurn.current += 1;
      const turn = saverTurn.current;
      if (!keep) setSaver({ wallet, state: SAVER_READING });
      void readSaver(contractId, wallet)
        .catch((): PoolProblem => UNEXPECTED)
        .then((answer) => {
          if (turn === saverTurn.current) setSaver({ wallet, state: saverState(answer) });
        });
    },
    [contractId],
  );

  const card = poolCardView(contractId !== null, reading);
  const wallet = hold.wallet.kind === 'connected' ? hold.wallet.address : null;
  const poolShown = card.kind === 'shown';

  // Once a wallet is connected and the pool is read: that wallet's shares, one read.
  useEffect(() => {
    if (wallet !== null && poolShown) readSaverNow(wallet, false);
  }, [wallet, poolShown, readSaverNow]);

  /** After a change, or on "Read again": the pool, the wallet's shares and its test XLM, each read again once. */
  const readAgain = () => {
    readPoolNow(true);
    if (wallet === null) return;
    readSaverNow(wallet, true);
    hold.readBalance(wallet, true);
  };

  const funded = hold.balance.kind === 'funded';
  const held = heldTestMoney(hold.balance);
  // The connected wallet's shares, once they are read: the pool's card draws them as that wallet's part of the tank.
  const yourShares = wallet !== null && saver.wallet === wallet && saver.state.kind === 'known' ? saver.state.shares : null;

  return (
    <>
      <PoolCard
        busy={hold.busy}
        card={card}
        locale={locale}
        onReadAgain={card.kind === 'shown' ? readAgain : () => readPoolNow(false)}
        testMoneyContract={props.testMoneyContract}
        yourShares={yourShares}
      />

      <WalletCard className="pool-card pool-wallet" hold={hold} intro={t('pool.walletIntro', locale)} locale={locale}>
        {wallet === null ? null : (
          <SaverPart
            busy={hold.busy}
            contractId={contractId}
            funded={funded}
            held={held}
            key={wallet}
            locale={locale}
            onBusy={hold.setBusy}
            onChanged={readAgain}
            onReadAgain={readAgain}
            onTryAgain={() => readSaverNow(wallet, false)}
            view={saverView(card, saver.wallet === wallet ? saver.state : SAVER_READING)}
            wallet={wallet}
          />
        )}
      </WalletCard>

      {wallet !== null && contractId !== null && card.kind === 'shown' && isOwner(card, wallet) ? (
        <OwnerCard
          busy={hold.busy}
          contractId={contractId}
          funded={funded}
          held={held}
          key={wallet}
          locale={locale}
          onBusy={hold.setBusy}
          onChanged={readAgain}
          poolTakesReward={card.takesReward}
          wallet={wallet}
        />
      ) : null}
    </>
  );
}
