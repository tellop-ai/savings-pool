'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';

import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

import { t } from '../lib/i18n/index.js';
import type { Locale } from '../lib/i18n/index.js';
import { addReward, putIn, takeOut } from '../lib/stellar/pool.ts';
import type { PoolChange, PoolStage } from '../lib/stellar/pool.ts';

import { sharesNumber, sharesProblemWords, testMoneyWords, typedProblemWords } from './pool-text.ts';
import type { TypedProblem } from './pool-text.ts';
import { changeOutcome, checkShares, checkTestMoney, clearsTyped } from './pool-view.ts';
import type { TakeOutState, TypedCheck } from './pool-view.ts';
import { OutcomeLine, WaitButton, useWait } from './wallet-card.tsx';
import type { Outcome } from './wallet-card.tsx';

/**
 * The pool's three forms: put test XLM in, take it out by handing shares back,
 * and (the owner only) add a reward. Each is one typed number, checked on the
 * page before the wallet opens, then prepared, approved in Varial and sent
 * (`lib/stellar/pool.ts`). The line under a form says how it ended, and says
 * "done" only after the network confirmed it.
 *
 * In every call the connected wallet is both the payer and the receiver.
 */

/** What every form is told by the page. */
type FormProps = {
  readonly locale: Locale;
  /** The published pool's address. */
  readonly contractId: string;
  /** The connected wallet: it signs, pays and receives. */
  readonly wallet: string;
  /** Whether a press is underway anywhere on the page: the buttons rest meanwhile. */
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  /** A change went through, or may have: the page reads its figures again, once. */
  readonly onChanged: () => void;
};

/** A second button that sends one fixed number, such as "Take out everything". */
type WholeAction = { readonly words: string; readonly value: bigint; readonly doneWords: string };

function ChangeForm(props: {
  readonly locale: Locale;
  readonly title: string;
  readonly label: string;
  readonly hint: string;
  readonly action: string;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onChanged: () => void;
  /** Why nothing can be sent now, in words; the form rests while it is set. */
  readonly rest: string | null;
  readonly check: (typed: string) => TypedCheck;
  /** The words for a typed number that cannot be used: of test XLM, or of shares. */
  readonly problemWords: (problem: TypedProblem, locale: Locale) => string;
  readonly send: (value: bigint, onStage: (stage: PoolStage) => void) => Promise<PoolChange>;
  readonly doneWords: (value: bigint) => string;
  readonly whole?: WholeAction;
  /** How the form's own button looks. A view has one filled button, so only the put-in leaves this out. */
  readonly actionLook?: 'outline';
}) {
  const { locale, busy } = props;
  const ids = useId();
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<TypedProblem | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const typedWait = useWait();
  const wholeWait = useWait();
  const resting = props.rest !== null;

  const sendNow = async (value: bigint, doneWords: string, run: typeof typedWait.run) => {
    setOutcome(null);
    const change = await run((onStage) => props.send(value, onStage), props.onBusy);
    setOutcome(changeOutcome(change, doneWords, locale));
    if (clearsTyped(change)) setTyped('');
    if (change.ok) props.onChanged();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || resting) return;
    const check = props.check(typed);
    setProblem(check.ok ? null : check.problem);
    if (!check.ok) {
      setOutcome(null);
      return;
    }
    await sendNow(check.value, props.doneWords(check.value), typedWait.run);
  };

  const sendWhole = (whole: WholeAction) => {
    if (busy || resting) return;
    setProblem(null);
    void sendNow(whole.value, whole.doneWords, wholeWait.run);
  };

  return (
    <form className="pool-form" noValidate onSubmit={submit}>
      <h3 className="pool-part-title">{props.title}</h3>
      {resting ? <p className="pool-note">{props.rest}</p> : null}
      <Field data-invalid={problem !== null}>
        <FieldLabel htmlFor={`${ids}-typed`}>{props.label}</FieldLabel>
        <Input
          aria-invalid={problem !== null}
          autoComplete="off"
          disabled={resting || typedWait.wait !== null || wholeWait.wait !== null}
          id={`${ids}-typed`}
          inputMode="decimal"
          onChange={(event) => setTyped(event.target.value)}
          value={typed}
        />
        <FieldDescription>{props.hint}</FieldDescription>
        {problem === null ? null : <FieldError>{props.problemWords(problem, locale)}</FieldError>}
      </Field>
      <div className="pool-form-actions">
        <WaitButton busy={busy || resting} locale={locale} type="submit" variant={props.actionLook} wait={typedWait.wait}>
          {props.action}
        </WaitButton>
        {props.whole === undefined ? null : (
          <WaitButton
            busy={busy || resting}
            locale={locale}
            onClick={() => props.whole !== undefined && sendWhole(props.whole)}
            variant="outline"
            wait={wholeWait.wait}
          >
            {props.whole.words}
          </WaitButton>
        )}
      </div>
      <OutcomeLine busy={busy} locale={locale} onCheckAgain={props.onChanged} outcome={outcome} />
    </form>
  );
}

/** A saver pays test XLM into the pool and receives shares at the value of one share now. */
export function PutInForm(props: FormProps & { /** The wallet's test XLM, when it is known. */ readonly held: bigint | null }) {
  const { locale } = props;
  return (
    <ChangeForm
      action={t('pool.putIn.action', locale)}
      busy={props.busy}
      check={(typed) => checkTestMoney(typed, props.held, locale)}
      doneWords={(amount) => t('pool.putIn.done', locale, { amount: testMoneyWords(amount, locale) })}
      hint={t('pool.putIn.hint', locale)}
      label={t('pool.putIn.amount', locale)}
      locale={locale}
      onBusy={props.onBusy}
      onChanged={props.onChanged}
      problemWords={typedProblemWords}
      rest={null}
      send={(amount, onStage) => putIn(props.contractId, props.wallet, amount, onStage)}
      title={t('pool.putIn.title', locale)}
    />
  );
}

/**
 * A saver hands shares back and receives test XLM at the value of one share
 * now. "Take out everything" sends the exact share units the pool counts for
 * this wallet, and so does a typed number equal to the shares the page shows
 * (`checkShares`), so that no sliver of a share stays behind.
 *
 * The form rests, and says why, while every press would be refused: with no
 * shares, and with a sliver of a share that is worth nothing now.
 */
export function TakeOutForm(
  props: FormProps & {
    /** The share units the wallet holds. */
    readonly shares: bigint;
    readonly shareDecimals: number;
    /** Whether the form is open, or why it rests. */
    readonly state: TakeOutState;
  },
) {
  const { locale, shares, shareDecimals } = props;
  const rest = { open: null, 'no-shares': t('pool.yours.none', locale), 'worth-nothing': t('pool.yours.worthNothing', locale) }[props.state];
  return (
    <ChangeForm
      action={t('pool.takeOut.action', locale)}
      actionLook="outline"
      busy={props.busy}
      check={(typed) => checkShares(typed, shares, shareDecimals, locale)}
      doneWords={(units) => t('pool.takeOut.done', locale, { count: sharesNumber(units, shareDecimals, locale) })}
      hint={t('pool.takeOut.hint', locale)}
      label={t('pool.takeOut.shares', locale)}
      locale={locale}
      onBusy={props.onBusy}
      onChanged={props.onChanged}
      problemWords={sharesProblemWords}
      rest={rest}
      send={(units, onStage) => takeOut(props.contractId, props.wallet, units, onStage)}
      title={t('pool.takeOut.title', locale)}
      whole={{ words: t('pool.takeOut.all', locale), value: shares, doneWords: t('pool.takeOut.doneAll', locale) }}
    />
  );
}

/**
 * The owner pays test XLM into the pool with no new shares, so every share is
 * worth more. It rests while the savers hold less than one whole share in all
 * (`takesReward` in `pool-view.ts`): most of such a reward would reach no
 * saver, and the contract refuses it.
 */
export function RewardForm(
  props: FormProps & {
    /** The owner's test XLM, when it is known. */
    readonly held: bigint | null;
    readonly poolTakesReward: boolean;
  },
) {
  const { locale } = props;
  return (
    <ChangeForm
      action={t('pool.reward.action', locale)}
      actionLook="outline"
      busy={props.busy}
      check={(typed) => checkTestMoney(typed, props.held, locale)}
      doneWords={(amount) => t('pool.reward.done', locale, { amount: testMoneyWords(amount, locale) })}
      hint={t('pool.reward.hint', locale)}
      label={t('pool.reward.amount', locale)}
      locale={locale}
      onBusy={props.onBusy}
      onChanged={props.onChanged}
      problemWords={typedProblemWords}
      rest={props.poolTakesReward ? null : t('pool.refusal.lessThanOneShare', locale)}
      send={(amount, onStage) => addReward(props.contractId, props.wallet, amount, onStage)}
      title={t('pool.reward.title', locale)}
    />
  );
}
