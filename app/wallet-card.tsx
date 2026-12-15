'use client';

import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';

import { formatDecimal } from '../lib/format.js';
import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { connectWallet, freighterStatus, insideTellopPreview } from '../lib/stellar/freighter.ts';
import type { ConnectResult } from '../lib/stellar/freighter.ts';
import { fundWithTestMoney } from '../lib/stellar/friendbot.ts';
import { loadBalances } from '../lib/stellar/horizon.ts';
import { balanceToStroops, explorerTxUrl, formatTestMoney } from '../lib/stellar/network.ts';
import type { StellarProblem } from '../lib/stellar/network.ts';

import { problemWords } from './stellar-problems.ts';
import { waitView, watchChanges } from './wallet-wait.ts';
import type { ChangeWait } from './wallet-wait.ts';

/**
 * The wallet card, the kit's own, and the only wallet flow this app has: it
 * finds Varial (the wallet once called Freighter), connects it, shows the
 * connected wallet with its test XLM, and offers free test XLM to a wallet
 * that has none.
 *
 * Two things differ from the kit's starting page. Its form that sends test XLM
 * to another wallet is gone, because this app has no such act: what a connected
 * wallet can do here is handed in as `children` (`pool-saver.tsx`). And the
 * flow lives in {@link useWallet}, so the page (`pool-area.tsx`) knows the
 * connected wallet too, while {@link WalletCard} only draws what it is handed.
 *
 * The rules it keeps (`AGENTS.md`, section 11):
 *  - Inside Tellop's preview no wallet can run, so the card only says how to
 *    open the app in a browser, and draws no button to connect.
 *  - As the page loads, the one question is `freighterStatus()`, and only its
 *    `available` is used. The wallet's test XLM waits for Connect.
 *  - No wallet, not connected, another network and no test XLM yet are
 *    ordinary states, each shown in words.
 */

const VARIAL_SITE = 'https://varialwallet.com/';

/** The person's wallet, as far as the page has found out. */
export type Wallet =
  | { readonly kind: 'checking' }
  | { readonly kind: 'preview' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'ready'; readonly problem: StellarProblem | null }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'wrong-network'; readonly address: string; readonly busy: boolean }
  | { readonly kind: 'connected'; readonly address: string };

/** The connected wallet's test XLM. */
export type Balance =
  | { readonly kind: 'reading' }
  | { readonly kind: 'not-funded' }
  | { readonly kind: 'funded'; readonly testMoney: string }
  | { readonly kind: 'problem'; readonly reason: StellarProblem };

/**
 * How a press ended, in words: `done` once the network confirmed it, `pending`
 * when it may still go through, `failed` otherwise. `hash` is set when there is
 * something to see on Stellar Expert.
 */
export type Outcome = {
  readonly look: 'done' | 'pending' | 'failed';
  readonly words: string;
  readonly hash: string | null;
};

/** Everything {@link useWallet} knows and can do, for the card and for the page. */
export type WalletHold = {
  readonly wallet: Wallet;
  readonly balance: Balance;
  /** Whether a press is underway anywhere on the page: every wallet button rests meanwhile. */
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly connectWait: ChangeWait | null;
  readonly fundingWait: ChangeWait | null;
  readonly fundingOutcome: Outcome | null;
  /** Asks Varial for the wallet that is on now. Also the way to change wallets. */
  readonly connect: () => void;
  readonly getTestMoney: (address: string) => void;
  /** Reads the wallet's test XLM once; `keep` leaves the last answer on screen meanwhile. */
  readonly readBalance: (address: string, keep: boolean) => void;
};

/** What a connect attempt leads to. */
export function afterConnect(answer: ConnectResult): Wallet {
  if (answer.ok) return { kind: 'connected', address: answer.address };
  if (answer.reason === 'wrong-network') return { kind: 'wrong-network', address: answer.address, busy: false };
  if (answer.reason === 'wallet-missing') return { kind: 'missing' };
  if (answer.reason === 'open-in-browser') return { kind: 'preview' };
  return { kind: 'ready', problem: answer.reason };
}

/** A wallet address shortened for reading: its first and last four characters. */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function testMoneyWords(amount: string, locale: Locale): string {
  const stroops = balanceToStroops(amount);
  const readable = stroops === null ? amount : formatDecimal(formatTestMoney(stroops), locale);
  return t('stellar.testMoney', locale, { amount: readable });
}

/** One button's wait (`wallet-wait.ts`): followed while the button is on the page, ended however its work ends. */
export function useWait() {
  const [wait, setWait] = useState<ChangeWait | null>(null);
  const [watch] = useState(() => watchChanges(setWait));
  useEffect(() => {
    watch.start();
    return watch.stop;
  }, [watch]);
  return { wait, run: watch.run };
}

/**
 * The wallet flow: looks for Varial as the page loads, connects on a press,
 * reads the connected wallet's test XLM, and gets free test XLM on a press.
 */
export function useWallet(locale: Locale): WalletHold {
  const [wallet, setWallet] = useState<Wallet>({ kind: 'checking' });
  const [balance, setBalance] = useState<Balance>({ kind: 'reading' });
  const [fundingOutcome, setFundingOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const connectWait = useWait();
  const fundingWait = useWait();
  const balanceTurn = useRef(0);

  useEffect(() => {
    if (insideTellopPreview()) {
      setWallet({ kind: 'preview' });
      return undefined;
    }
    let wanted = true;
    void freighterStatus().then((status) => {
      if (wanted) setWallet(status.available ? { kind: 'ready', problem: null } : { kind: 'missing' });
    });
    return () => {
      wanted = false;
    };
  }, []);

  const readBalance = useCallback((address: string, keep: boolean) => {
    balanceTurn.current += 1;
    const turn = balanceTurn.current;
    if (!keep) setBalance({ kind: 'reading' });
    void loadBalances(address).then((answer) => {
      if (turn !== balanceTurn.current) return;
      if (!answer.ok) setBalance({ kind: 'problem', reason: answer.reason });
      else setBalance(answer.state === 'funded' ? { kind: 'funded', testMoney: answer.testMoney } : { kind: 'not-funded' });
    });
  }, []);

  const connect = async () => {
    setFundingOutcome(null);
    setWallet(wallet.kind === 'wrong-network' ? { ...wallet, busy: true } : { kind: 'connecting' });
    const answer = await connectWait.run((onStage) => {
      onStage('connecting');
      return connectWallet();
    });
    const next = afterConnect(answer);
    setWallet(next);
    if (next.kind === 'connected') readBalance(next.address, false);
  };

  const getTestMoney = async (address: string) => {
    setFundingOutcome(null);
    const answer = await fundingWait.run((onStage) => {
      onStage('funding');
      return fundWithTestMoney(address);
    }, setBusy);
    if (!answer.ok) {
      setFundingOutcome({ look: 'failed', words: problemWords(answer.reason, locale), hash: null });
      return;
    }
    if (answer.state === 'funded') setFundingOutcome({ look: 'done', words: t('wallet.funded', locale), hash: answer.hash });
    readBalance(address, true);
  };

  return {
    wallet,
    balance,
    busy,
    setBusy,
    connectWait: connectWait.wait,
    fundingWait: fundingWait.wait,
    fundingOutcome,
    connect: () => void connect(),
    getTestMoney: (address) => void getTestMoney(address),
    readBalance,
  };
}

/**
 * A wallet button: its own words at rest; while it works, a working mark and
 * its busy words, and under it the lines about Varial (`wallet-wait.ts`). The
 * mark is the kit's spinner, hidden from screen readers: the words say it.
 * Only a button told to (`type="submit"`) sends the form it stands in.
 */
export function WaitButton(props: {
  readonly wait: ChangeWait | null;
  readonly locale: Locale;
  readonly busy: boolean;
  readonly variant?: 'outline';
  readonly onClick?: () => void;
  readonly type?: 'submit';
  readonly children: ReactNode;
}) {
  const view = waitView(props.wait, props.locale);
  return (
    <div className="flex flex-col items-start">
      <Button className="pool-action" disabled={props.busy} onClick={props.onClick} size="lg" type={props.type ?? 'button'} variant={props.variant}>
        {view.working ? (
          <Spinner
            aria-hidden="true"
            aria-label={undefined}
            className="motion-reduce:animate-none"
            data-icon="inline-start"
            role={undefined}
          />
        ) : null}
        {view.step ?? props.children}
      </Button>
      <div aria-atomic="false" role="status">
        {view.lines.map((line) => (
          <p className="pool-small pool-wait-line" key={line}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

/**
 * How a press ended, in words, with its Stellar Expert link outside the
 * preview when there is something to see. One that may still go through is a
 * status, not a failure, with "Check again" to read the figures again.
 */
export function OutcomeLine(props: {
  readonly outcome: Outcome | null;
  readonly locale: Locale;
  readonly busy?: boolean;
  readonly onCheckAgain?: () => void;
}) {
  const { outcome, locale } = props;
  if (outcome === null) return null;
  const link = outcome.hash !== null && !insideTellopPreview() ? explorerTxUrl(outcome.hash) : null;
  return (
    <div className="pool-outcome" data-look={outcome.look}>
      {outcome.look === 'done' ? (
        <p className="pool-outcome-words" role="status">
          <CircleCheck aria-hidden="true" />
          {outcome.words}
        </p>
      ) : null}
      {outcome.look === 'pending' ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="pool-outcome-words" role="status">
            <Clock aria-hidden="true" />
            {outcome.words}
          </p>
          {props.onCheckAgain === undefined ? null : (
            <Button className="pool-quiet-action" disabled={props.busy} onClick={props.onCheckAgain} size="sm" variant="outline">
              {t('wallet.checkAgain', locale)}
            </Button>
          )}
        </div>
      ) : null}
      {outcome.look === 'failed' ? (
        <p className="pool-outcome-words text-destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          {outcome.words}
        </p>
      ) : null}
      {link === null ? null : (
        <a className="pool-link" href={link} rel="noopener noreferrer" target="_blank">
          {t('wallet.seeOnExplorer', locale)}
        </a>
      )}
    </div>
  );
}

/**
 * The card itself. `intro` says what connecting is for in this app, and
 * `children` is what a connected wallet can do here.
 */
export function WalletCard(props: {
  readonly locale: Locale;
  readonly hold: WalletHold;
  readonly intro: string;
  readonly className?: string;
  readonly children?: ReactNode;
}) {
  const { locale, hold } = props;
  const { wallet, balance } = hold;

  return (
    <Card className={props.className} data-stellar-wallet-panel="" data-wallet={wallet.kind}>
      <CardHeader>
        <CardTitle>
          <h2 className="pool-card-heading">{t('wallet.title', locale)}</h2>
        </CardTitle>
        <CardDescription>{props.intro}</CardDescription>
      </CardHeader>
      <CardContent className="pool-wallet-body">
        {wallet.kind === 'checking' ? (
          <p className="pool-status" role="status">
            {t('wallet.checking', locale)}
          </p>
        ) : null}

        {wallet.kind === 'preview' ? <p className="pool-note">{problemWords('open-in-browser', locale)}</p> : null}

        {wallet.kind === 'missing' ? (
          <div className="pool-wallet-state">
            <p className="pool-note">{problemWords('wallet-missing', locale)}</p>
            <div className="flex flex-wrap items-center gap-4">
              <Button className="pool-action" disabled size="lg">
                {t('wallet.connect', locale)}
              </Button>
              <a className="pool-link" href={VARIAL_SITE} rel="noopener noreferrer" target="_blank">
                {t('wallet.getFreighter', locale)}
              </a>
            </div>
          </div>
        ) : null}

        {wallet.kind === 'ready' || wallet.kind === 'connecting' ? (
          <div className="pool-wallet-state">
            {wallet.kind === 'ready' && wallet.problem !== null ? (
              <p className="m-0 text-sm text-destructive" role="alert">
                {problemWords(wallet.problem, locale)}
              </p>
            ) : null}
            <WaitButton busy={wallet.kind === 'connecting'} locale={locale} onClick={hold.connect} wait={hold.connectWait}>
              {t('wallet.connect', locale)}
            </WaitButton>
          </div>
        ) : null}

        {wallet.kind === 'wrong-network' ? (
          <div className="pool-wallet-state">
            <p className="m-0 text-sm" title={wallet.address}>
              {t('wallet.address', locale)}: {shortAddress(wallet.address)}
            </p>
            <p className="pool-note" data-tone="waits" role="alert">
              {t('wallet.wrongNetwork', locale)}
            </p>
            <WaitButton busy={wallet.busy} locale={locale} onClick={hold.connect} variant="outline" wait={hold.connectWait}>
              {t('wallet.checkAgain', locale)}
            </WaitButton>
          </div>
        ) : null}

        {wallet.kind === 'connected' ? (
          <div className="pool-wallet-connected">
            <div className="pool-wallet-own">
              <dl className="pool-figures">
                <dt>{t('wallet.address', locale)}</dt>
                <dd title={wallet.address}>
                  {shortAddress(wallet.address)}
                </dd>
                <dt>{t('wallet.balance', locale)}</dt>
                <dd>
                  {balance.kind === 'funded' ? testMoneyWords(balance.testMoney, locale) : null}
                  {balance.kind === 'not-funded' ? testMoneyWords('0', locale) : null}
                  {balance.kind === 'reading' ? (
                    <span className="text-muted-foreground" role="status">
                      {t('wallet.balanceReading', locale)}
                    </span>
                  ) : null}
                </dd>
              </dl>

              <div className="flex flex-col items-start gap-1.5">
                <Button className="pool-quiet-action" disabled={hold.busy} onClick={hold.connect} size="sm" variant="outline">
                  {t('wallet.connectAgain', locale)}
                </Button>
                <p className="pool-small">{t('wallet.connectAgainHint', locale)}</p>
              </div>

              {balance.kind === 'not-funded' ? (
                <div className="pool-wallet-state">
                  <p className="pool-note">{problemWords('not-funded', locale)}</p>
                  <WaitButton busy={hold.busy} locale={locale} onClick={() => hold.getTestMoney(wallet.address)} wait={hold.fundingWait}>
                    {t('wallet.getTestMoney', locale)}
                  </WaitButton>
                </div>
              ) : null}

              <OutcomeLine locale={locale} outcome={hold.fundingOutcome} />

              {balance.kind === 'problem' ? (
                <div className="pool-note" data-tone="refused">
                  <p className="m-0 text-sm text-destructive" role="alert">
                    {problemWords(balance.reason, locale)}
                  </p>
                  <Button onClick={() => hold.readBalance(wallet.address, false)} variant="outline">
                    {t('wallet.tryAgain', locale)}
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="pool-wallet-acts">{props.children}</div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
