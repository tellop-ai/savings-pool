/**
 * The savings pool's page drawn by React itself, on the server, from the real
 * components and the real locale files: the first page, and each state of the
 * pool's card, the wallet card, the saver's part and the owner's card.
 *
 * Held here: the first page opens with what the app is and that its money is
 * test money, then draws a tank (the example before the pool is published, the
 * pool's own after), the working part and how it works in three steps, and
 * asks nothing of the network to draw, with the page's frame drawn both ways,
 * not published and published; each tank is drawn to its own numbers, and the
 * row under a tank names only the columns the tank draws; before publishing, the pool's card says what
 * goes into each of the four values and shows the test money's address; inside
 * Tellop's preview the wallet card only says to open the app in a browser;
 * with no wallet, with a wallet on another network, with no test XLM, while a
 * press is underway and after the test network was cleared, each state is
 * drawn in words; a pool that everyone left says why one share is not worth
 * 1 test XLM there; the forms are drawn only for a wallet that holds test XLM,
 * and rest, each with its reason, when every press would be refused (no
 * shares, a sliver of a share worth nothing, savers with less than one whole
 * share in all); the four values are named as Tellop's Stellar page draws
 * them; only a button told to sends a form;
 * a Stellar Expert link is drawn only outside the preview; every control is a
 * kit piece; no bare message key reaches the page; and every word the app's
 * own files look up is there in English and in Turkish.
 *
 * The `.tsx` and `.jsx` files are turned into plain JavaScript here with
 * Next's own compiler, as `tests/chart.test.mjs` does. Nothing reaches the
 * network: every drawing is made with the network and the console watched.
 *
 * The first page takes the project's language (`getLocale()`). It draws here
 * in a language this file pins, English and then Turkish, never the one in
 * `lib/i18n/language.json`: Tellop writes "tr" there for a person who reads
 * Turkish, and `tests/i18n.test.mjs` rewrites the file for a moment while the
 * other test files run beside it.
 *
 * What this file cannot hold: React draws here once, with no browser, so no
 * effect runs and no form is sent. A press is held only where a part keeps
 * nothing of its own (the saver's "Try again"), and each form is held as far
 * as what it hands to its box and buttons: the check on a typed number, its
 * words, and the number "Take out everything" sends. What happens between a
 * press and the wallet (the error under the box, the cleared box, the reading
 * after a change) is not held. What a press leads to is held as far as it is
 * decided outside the components (`tests/pool-view.test.mjs`,
 * `tests/pool.test.mjs`).
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { CONTRACT_ID, FRIEND, WALLET, captureConsole, installFakeNetwork } from './fixtures/stellar/fake-network.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../', import.meta.url);
const swc = require('next/dist/build/swc/index.js');
await swc.loadBindings();

/** The project's language as `lib/i18n/index.js` reads it, in this file only: `inLanguage` sets it; English otherwise. */
const PINNED_LANGUAGE = `data:text/javascript,${encodeURIComponent(
  `export { readWords } from ${JSON.stringify(new URL('../lib/i18n/language.node.js', import.meta.url).href)};
   export function readLanguage() { return JSON.stringify({ language: globalThis.savingsPoolTestLanguage ?? 'en' }); }`,
)}`;

/** Runs `work` with the project's language pinned to `locale`. */
async function inLanguage(locale, work) {
  globalThis.savingsPoolTestLanguage = locale;
  try {
    return await work();
  } finally {
    delete globalThis.savingsPoolTestLanguage;
  }
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '#project-language') return { url: PINNED_LANGUAGE, shortCircuit: true };
    // `@/` is the app's own folder; the kit's pieces are `.jsx`, its plain modules `.js`.
    if (specifier.startsWith('@/')) {
      for (const ending of ['.jsx', '.js', '/index.js']) {
        const candidate = new URL(`${specifier.slice(2)}${ending}`, root);
        if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    const typed = url.endsWith('.tsx');
    if (!typed && !url.endsWith('.jsx')) return nextLoad(url, context);
    const { code } = swc.transformSync(readFileSync(fileURLToPath(url), 'utf8'), {
      filename: fileURLToPath(url),
      jsc: {
        parser: typed ? { syntax: 'typescript', tsx: true } : { syntax: 'ecmascript', jsx: true },
        transform: { react: { runtime: 'automatic' } },
        target: 'es2022',
      },
      module: { type: 'es6' },
    });
    return { format: 'module', source: code, shortCircuit: true };
  },
});

const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');
const { default: Page } = await import('../app/page.tsx');
const { PoolFirstPage } = await import('../app/pool-first-page.tsx');
const { PoolArea } = await import('../app/pool-area.tsx');
const { PoolCard } = await import('../app/pool-card.tsx');
const { PoolExample, REAL_ONE_SHARE_AFTER, exampleMoments } = await import('../app/pool-example.tsx');
const { GAUGE_WHOLE, gaugeTop, gaugeView, thousandths } = await import('../app/pool-gauge-scale.ts');
const { PutInForm, RewardForm, TakeOutForm } = await import('../app/pool-forms.tsx');
const { OwnerCard } = await import('../app/pool-owner.tsx');
const { SaverPart } = await import('../app/pool-saver.tsx');
const { OutcomeLine, WaitButton, WalletCard, afterConnect, shortAddress } = await import('../app/wallet-card.tsx');
const { poolCardView } = await import('../app/pool-view.ts');
const { problemWords } = await import('../app/stellar-problems.ts');
const { MESSAGES, getLocale, t } = await import('../lib/i18n/index.js');
const { TEST_MONEY_CONTRACT } = await import('../lib/stellar/deployment.ts');
const { wholeShare } = await import('../lib/stellar/pool.ts');
const { insideTellopPreview } = await import('../lib/stellar/freighter.ts');
const { loadContractRecord } = await import('../lib/stellar/server.ts');

const BOTH = ['en', 'tr'];
const OWNER = WALLET.publicKey();
const SAVER = FRIEND.publicKey();
const XLM = BigInt(10_000_000);
const DECIMALS = 13;
const SHARE = wholeShare(DECIMALS);
const HASH = 'ab'.repeat(32);
const noop = () => {};

/**
 * The name Tellop's Stellar page draws for a publish value, from its key in the
 * values file: a space for each `_`, and a capital first letter. The same in
 * every language. (Tellop's own rule, `stellarValueName`, written again here:
 * the app's tests cannot import from Tellop.)
 */
function asTellopNamesIt(key) {
  const words = key.replace(/_+/g, ' ').trim().toLowerCase();
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The four publish values, in the contract's own order, as the values file names them. */
const VALUE_KEYS = Object.keys(JSON.parse(readFileSync(new URL('../stellar/contracts/pool.values.json', import.meta.url), 'utf8')));

/** The word that names each of them on the card, in the same order. */
const VALUE_WORDS = Object.freeze(['pool.setup.valueOwner', 'pool.setup.valueMoney', 'pool.setup.valueShareName', 'pool.setup.valueShareSymbol']);

/** The pool after two savers put in 60 and 40 test XLM and the owner added 10: what the contract's own tests hold. */
const FACTS = Object.freeze({
  ok: true,
  owner: OWNER,
  moneyContract: TEST_MONEY_CONTRACT,
  shareName: 'Pool share',
  shareSymbol: 'POOL',
  shareDecimals: DECIMALS,
  oneShareWorth: BigInt(10_999_999),
  money: BigInt(110) * XLM,
  shares: BigInt(100) * SHARE,
});

/** Draws `element` with the network and the console watched: neither may be touched. */
function draw(element) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    return renderToString(element);
  } finally {
    quiet.restore();
    network.restore();
    assert.deepEqual(quiet.seen, [], 'something was written to the console');
    assert.deepEqual(network.requests, [], 'the network was asked something');
  }
}

/** HTML as the words a person reads: React's joins and the tags taken out, the entities put back. */
function text(html) {
  return html
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, '\'')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/** Whether the drawing shows `words`. */
function shows(html, words) {
  return text(html).includes(words);
}

/** Message keys that reached the page as they are, because no word was found for them. */
function bareKeys(html) {
  return Object.keys(MESSAGES.en).filter((key) => html.includes(key));
}

/** Every button on the drawing: its words, whether it rests, and what it is told to do in a form. */
function buttons(html) {
  return [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map((match) => ({
    words: text(match[2]).trim(),
    resting: /\sdisabled=""/.test(match[1]),
    type: /\stype="([^"]*)"/.exec(match[1])?.[1] ?? null,
    kit: /\sdata-slot="button"/.test(match[1]),
  }));
}

/** The one button that reads `words`. */
function button(html, words) {
  const found = buttons(html).filter((candidate) => candidate.words === words);
  assert.equal(found.length, 1, `expected one button "${words}", found ${found.length} among ${JSON.stringify(buttons(html).map((b) => b.words))}`);
  return found[0];
}

/** Every text box on the drawing, and whether it rests. */
function inputs(html) {
  return [...html.matchAll(/<input\b([^>]*)>/g)].map((match) => ({ resting: /\sdisabled=""/.test(match[1]), kit: /\sdata-slot="input"/.test(match[1]) }));
}

/** Every link on the drawing. */
function links(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map((match) => ({
    href: /\shref="([^"]*)"/.exec(match[1])?.[1] ?? null,
    safe: /\srel="noopener noreferrer"/.test(match[1]) && /\starget="_blank"/.test(match[1]),
    words: text(match[2]).trim(),
  }));
}

/** What every drawing here must hold: kit controls only, and no key in place of a word. */
function assertKitOnly(html, what) {
  assert.deepEqual(buttons(html).filter((candidate) => !candidate.kit), [], `${what}: a button that is not the kit's`);
  assert.deepEqual(inputs(html).filter((candidate) => !candidate.kit), [], `${what}: a text box that is not the kit's`);
  assert.deepEqual(bareKeys(html), [], `${what}: a message key reached the page`);
  assert.doesNotMatch(html, /<select\b|<textarea\b/, `${what}: a control that is not the kit's`);
}

/**
 * How a page's address starts inside Tellop's preview, taken from the kit's own
 * check (`insideTellopPreview` in `lib/stellar/freighter.ts`) rather than
 * written again here.
 */
const PREVIEW_PROTOCOL = /pageLocation\(\)\?\.protocol === '([a-z-]+:)'/.exec(readFileSync(new URL('../lib/stellar/freighter.ts', import.meta.url), 'utf8'))?.[1];

/** Runs `work` as a page inside Tellop's preview would. */
function insidePreview(work) {
  globalThis.window = { location: { protocol: PREVIEW_PROTOCOL } };
  try {
    return work();
  } finally {
    delete globalThis.window;
  }
}

/** What the wallet card is handed, with nothing underway. */
function hold(wallet, more = {}) {
  return {
    wallet,
    balance: { kind: 'reading' },
    busy: false,
    setBusy: noop,
    connectWait: null,
    fundingWait: null,
    fundingOutcome: null,
    connect: noop,
    getTestMoney: noop,
    readBalance: noop,
    ...more,
  };
}

/** Stands for what a connected wallet can do here: drawn only for a connected wallet. */
const CHILD_WORDS = 'what a connected wallet can do';

function walletCard(locale, held) {
  const html = draw(
    createElement(WalletCard, { locale, hold: held, intro: t('pool.walletIntro', locale), className: 'pool-card pool-wallet' }, createElement('p', null, CHILD_WORDS)),
  );
  assertKitOnly(html, `wallet card ${held.wallet.kind} ${locale}`);
  assert.match(html, /data-stellar-wallet-panel=""/);
  assert.ok(shows(html, t('wallet.title', locale)) && shows(html, t('pool.walletIntro', locale)));
  return html;
}

const CONNECTED = Object.freeze({ kind: 'connected', address: SAVER });

/* ------------------------------------------------------------------------ */
/* The first page                                                           */
/* ------------------------------------------------------------------------ */

test('the pinned language is the one the first page reads, whatever language.json holds', async () => {
  assert.equal(getLocale(), 'en');
  assert.equal(await inLanguage('tr', () => getLocale()), 'tr');
  assert.equal(getLocale(), 'en');
});

test('the first page draws its frame for the pool’s own record, in the pinned language, with Tellop’s marker on the outermost element', async () => {
  // The working part follows the pool's record, which Tellop writes when the pool is published.
  const record = await loadContractRecord('pool');
  for (const locale of BOTH) {
    const html = await inLanguage(locale, async () => draw(await Page()));
    // Tellop looks for the marker on the outermost element.
    assert.match(html, /^<main class="pool-page" data-pool="(waiting|published)" data-tellop-app-marker="ok">/);
    assert.match(html, /<\/main>$/);
    assert.match(html, new RegExp(`data-pool="${record.published ? 'published' : 'waiting'}"`));
    // The page is its frame, drawn for the record and in the language the page reads.
    assert.equal(html, draw(createElement(PoolFirstPage, { contractId: record.published ? record.contractId : null, locale })));
  }
});

for (const locale of BOTH) {
  // The frame is drawn both ways: no test run has a published pool's record, so the page itself shows only one.
  for (const [state, contractId] of [['waiting', null], ['published', CONTRACT_ID]]) {
    test(`${locale}: the first page, ${state === 'waiting' ? 'not published' : 'published'}, says what the app is, draws a tank beside it, then the working part and how it works`, () => {
      const published = contractId !== null;
      const html = draw(createElement(PoolFirstPage, { contractId, locale }));
      const words = text(html);
      const number = (english) => (locale === 'tr' ? english.replace('.', ',') : english);

      assert.match(html, new RegExp(`^<main class="pool-page" data-pool="${state}" data-tellop-app-marker="ok">`));
      assert.match(html, /<\/main>$/);
      assertKitOnly(html, `first page ${state} ${locale}`);

      // The opening: the name, then what the app is and what it shows about Stellar, and that the money is test money.
      assert.match(html, new RegExp(`<h1 class="pool-title">${MESSAGES[locale]['app.title']}</h1>`));
      for (const key of ['stellar.testNetwork', 'stellar.testMoneyApp', 'app.tagline', 'pool.intro', 'pool.how.builtOn']) {
        assert.ok(words.includes(MESSAGES[locale][key]), `${locale}: ${key} is not on the page`);
      }

      // The test network and the test money come before the name. Then the first tank: the example until the pool is
      // published, the pool's own card after, with the example below the working part. "How it works" closes the page,
      // and its last line ties the example's clean figure to what a published pool answers.
      const rounding = t('pool.how.rounding', locale, { example: `${number('1.1')} test XLM`, real: `${number('1.0999999')} test XLM` });
      const tanks = published ? ['pool.card.title', 'wallet.title', 'pool.example.title'] : ['pool.example.title', 'pool.setup.title', 'wallet.title'];
      const order = ['stellar.testNetwork', 'stellar.testMoneyApp', 'app.title', 'app.tagline', 'pool.intro', ...tanks, 'pool.how.title', 'pool.how.putIn', 'pool.how.reward', 'pool.how.takeOut', 'pool.how.builtOn'];
      // Each part is looked for as the page writes it: a card's title as that card's heading, since a title's word can
      // stand in other lines too (the Turkish name of the app holds the pool card's title).
      const asWritten = (said) => said.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;');
      const placeOf = (key) => {
        const said = asWritten(MESSAGES[locale][key]);
        if (key === 'app.title') return html.indexOf(`>${said}</h1>`);
        return key.endsWith('.title') ? html.indexOf(`>${said}</h2>`) : html.indexOf(said);
      };
      const places = [...order.map(placeOf), html.indexOf(asWritten(rounding))];
      assert.ok(places.every((place) => place >= 0), `${locale}: ${JSON.stringify(places)}`);
      assert.deepEqual([...places].sort((x, y) => x - y), places, `${locale}: the page's parts are out of order`);
      assert.equal(html.match(/<li class="pool-step">/g)?.length, 3);
      for (const key of ['pool.how.putInTitle', 'pool.how.rewardTitle', 'pool.how.takeOutTitle']) assert.ok(words.includes(MESSAGES[locale][key]), key);

      // Exactly one heading names the page, and each card has its own.
      assert.equal(html.match(/<h1\b/g)?.length, 1);
      assert.equal(html.match(/<h2 class="pool-card-heading"/g)?.length, 4);
      // The example's two tanks are on the page in either state, each with its water, and the example is drawn once.
      assert.equal(html.match(/<div class="pool-moment" data-stage="(before|after)">/g)?.length, 2);
      assert.equal(html.match(/<rect class="pool-gauge-part"/g)?.length, 4);
      assert.equal(html.split(MESSAGES[locale]['pool.example.title']).length, 2);
      // A published pool's own tank stands before the example's, empty while the pool is read; before publishing there is no such tank.
      assert.equal(html.match(/<div aria-hidden="true" class="pool-gauge">/g)?.length, published ? 3 : 2);

      // As the page loads, the wallet card only looks for Varial: nothing to type, no Connect button, no link.
      assert.ok(words.includes(MESSAGES[locale]['wallet.checking']));
      assert.deepEqual(inputs(html), []);
      assert.equal(buttons(html).some((candidate) => candidate.words === MESSAGES[locale]['wallet.connect']), false);
      assert.deepEqual(links(html), [], `${locale}: a first paint draws no link`);

      // Not published: the card that says how to publish, with the test money's address. Published: the pool being read.
      assert.equal(words.includes(MESSAGES[locale]['pool.setup.title']), !published);
      assert.equal(html.includes(TEST_MONEY_CONTRACT), !published);
      assert.equal(words.includes(MESSAGES[locale]['pool.card.reading']), published);
      assert.deepEqual(buttons(html).map((candidate) => candidate.words), published ? [] : [MESSAGES[locale]['pool.setup.copy']]);
    });
  }

  test(`${locale}: the example is marked as one and shows what a reward does, with no network`, () => {
    const html = draw(createElement(PoolExample, { locale }));
    const words = text(html);
    const number = (english) => (locale === 'tr' ? english.replace('.', ',') : english);
    assertKitOnly(html, `example ${locale}`);

    assert.ok(words.includes(MESSAGES[locale]['pool.example.badge']));
    assert.ok(words.includes(MESSAGES[locale]['pool.example.note']));
    assert.ok(words.includes(MESSAGES[locale]['pool.example.before']));
    assert.ok(words.includes(t('pool.example.after', locale, { amount: '10 test XLM' })));
    assert.ok(words.includes(MESSAGES[locale]['pool.example.lesson']));
    // One row under the pair says what a tank's marks mean and what it measures, with the value its top stands for.
    assert.ok(words.includes(MESSAGES[locale]['pool.gauge.start']));
    assert.ok(words.includes(MESSAGES[locale]['pool.gauge.reward']));
    assert.ok(words.includes(t('pool.gauge.axes', locale, { top: `${number('1.5')} test XLM` })));

    // Before: 100 test XLM, 100 shares, one share worth 1. After: 110 test XLM, still 100 shares, one share worth 1.1.
    const cut = html.indexOf('<div class="pool-moment" data-stage="after">');
    const [before, after] = cut > 0 && html.split('<div class="pool-moment"').length === 3 ? [html.slice(0, cut), html.slice(cut)] : [null, null];
    assert.ok(before !== null, 'the example draws its two moments');
    // Each moment has its tank, and a tank is for the eye only: its numbers are the words beside it.
    for (const moment of [before, after]) assert.equal(moment.match(/<div aria-hidden="true" class="pool-gauge">/g)?.length, 1);
    assert.ok(shows(before, `${MESSAGES[locale]['pool.inPool']} 100 test XLM`));
    assert.ok(shows(before, `${MESSAGES[locale]['pool.sharesInAll']} 100 `));
    assert.ok(shows(before, `${MESSAGES[locale]['pool.oneShare']} 1 test XLM`));
    assert.ok(shows(after, `${MESSAGES[locale]['pool.inPool']} 110 test XLM`));
    assert.ok(shows(after, `${MESSAGES[locale]['pool.sharesInAll']} 100 `));
    assert.ok(shows(after, `${MESSAGES[locale]['pool.oneShare']} ${number('1.1')} test XLM`));
    // Only the second moment says how much one share rose: the difference of the two moments' own figures.
    assert.ok(shows(after, `+${number('0.1')} test XLM`));
    assert.equal(before.includes('pool-rise'), false);
    assert.equal(after.match(/<span class="pool-rise">/g)?.length, 1);

    // Nobody's shares change; each saver's are worth more.
    const line = (name, shares, amount) => t('pool.example.saverLine', locale, { name: MESSAGES[locale][name], shares, amount: `${amount} test XLM` });
    assert.ok(shows(before, line('pool.example.saverOne', '60', '60')));
    assert.ok(shows(before, line('pool.example.saverTwo', '40', '40')));
    assert.ok(shows(after, line('pool.example.saverOne', '60', '66')));
    assert.ok(shows(after, line('pool.example.saverTwo', '40', '44')));
  });
}

test('the example’s numbers follow from its own sums, and its note states what the published pool really answers', () => {
  const { before, after, reward } = exampleMoments();
  assert.equal(reward, BigInt(10) * XLM);
  assert.deepEqual(before, {
    money: BigInt(100) * XLM,
    shares: BigInt(100) * XLM,
    oneShare: XLM,
    savers: [
      { shares: BigInt(60) * XLM, worth: BigInt(60) * XLM },
      { shares: BigInt(40) * XLM, worth: BigInt(40) * XLM },
    ],
  });
  assert.deepEqual(after, {
    money: BigInt(110) * XLM,
    shares: BigInt(100) * XLM,
    oneShare: BigInt(11_000_000),
    savers: [
      { shares: BigInt(60) * XLM, worth: BigInt(66) * XLM },
      { shares: BigInt(40) * XLM, worth: BigInt(44) * XLM },
    ],
  });
  // A reward adds test XLM and no share, and what the savers hold is worth all of it.
  assert.equal(after.money - before.money, reward);
  assert.equal(after.savers[0].worth + after.savers[1].worth, after.money);

  // The vault's own sum for one whole share after the reward: shares × (money + 1) / (all shares + 10^6), cut.
  const real = (SHARE * (BigInt(110) * XLM + BigInt(1))) / (BigInt(100) * SHARE + BigInt(1_000_000));
  assert.equal(real, BigInt(10_999_999));
  assert.equal(REAL_ONE_SHARE_AFTER, real);
  // The contract's own tests hold the same figure after the same story.
  assert.match(readFileSync(new URL('../contracts/pool/src/test.rs', import.meta.url), 'utf8'), /10_999_999/);
});

/* ------------------------------------------------------------------------ */
/* Before publishing, and the pool's card                                   */
/* ------------------------------------------------------------------------ */

for (const locale of BOTH) {
  test(`${locale}: before publishing, the working part says what goes into each value and shows the test money’s address`, () => {
    const html = draw(createElement(PoolArea, { locale, contractId: null, testMoneyContract: TEST_MONEY_CONTRACT }));
    const words = text(html);
    assertKitOnly(html, `not published ${locale}`);

    assert.ok(words.includes(MESSAGES[locale]['pool.setup.title']));
    assert.equal(html.includes(`<h2 class="pool-card-heading">${MESSAGES[locale]['pool.card.title']}</h2>`), false);
    for (const key of ['pool.setup.intro', 'pool.setup.owner', 'pool.setup.money', 'pool.setup.shareName', 'pool.setup.shareSymbol', 'pool.setup.after']) {
      assert.ok(words.includes(MESSAGES[locale][key]), `${locale}: ${key}`);
    }
    // Each value under the name Tellop's Stellar page draws for it, in the contract's order: words, never the raw key.
    const named = [...html.matchAll(/<h3 class="pool-guide-name">([^<]*)<\/h3>/g)].map((match) => match[1]);
    assert.deepEqual(named, VALUE_KEYS.map(asTellopNamesIt));
    // A name is a heading, never a pill: the only thing in the card that looks like a control is the copy button.
    assert.doesNotMatch(html, /data-slot="badge"/);
    assert.deepEqual(named, ['Owner', 'Money contract', 'Share name', 'Share symbol']);
    for (const key of VALUE_KEYS.filter((candidate) => candidate.includes('_'))) assert.equal(words.includes(key), false, `${locale}: the raw key ${key} is on the page`);
    // The test money's address, whole, from the kit's own constant.
    assert.match(html, new RegExp(`<p class="pool-address">${TEST_MONEY_CONTRACT}</p>`));
    assert.equal(button(html, MESSAGES[locale]['pool.setup.copy']).resting, false);
    // Nothing is read, and nothing can be sent: the wallet card looks for Varial and draws no form.
    assert.equal(words.includes(MESSAGES[locale]['pool.card.reading']), false);
    assert.ok(words.includes(MESSAGES[locale]['wallet.checking']));
    assert.deepEqual(inputs(html), []);
    assert.deepEqual(links(html), []);
    assert.equal(words.includes(MESSAGES[locale]['pool.owner.title']), false);
  });

  test(`${locale}: a published pool’s first paint says it is being read, and asks nothing before the page is in the browser`, () => {
    const html = draw(createElement(PoolArea, { locale, contractId: CONTRACT_ID, testMoneyContract: TEST_MONEY_CONTRACT }));
    const words = text(html);
    assertKitOnly(html, `published first paint ${locale}`);
    assert.ok(html.includes(`<h2 class="pool-card-heading">${MESSAGES[locale]['pool.card.title']}</h2>`));
    assert.ok(words.includes(MESSAGES[locale]['pool.card.reading']));
    assert.equal(words.includes(MESSAGES[locale]['pool.setup.title']), false);
    assert.equal(html.includes(TEST_MONEY_CONTRACT), false);
    assert.ok(words.includes(MESSAGES[locale]['wallet.checking']));
    assert.deepEqual(buttons(html), []);
    assert.deepEqual(inputs(html), []);
    assert.deepEqual(links(html), []);
  });
}

/** Draws the pool's card in one state. */
function poolCard(locale, card, busy = false) {
  const html = draw(createElement(PoolCard, { card, locale, testMoneyContract: TEST_MONEY_CONTRACT, busy, onReadAgain: noop }));
  assertKitOnly(html, `pool card ${card.kind} ${locale}`);
  return html;
}

for (const locale of BOTH) {
  const number = (english) => (locale === 'tr' ? english.replace('.', ',') : english);

  test(`${locale}: the pool’s card shows one share’s worth, the test XLM in the pool, the shares in all and the owner`, () => {
    const html = poolCard(locale, poolCardView(true, FACTS));
    const words = text(html);
    assert.ok(words.includes(MESSAGES[locale]['pool.card.title']));
    assert.ok(words.includes(t('pool.card.share', locale, { name: 'Pool share', symbol: 'POOL' })));
    assert.match(MESSAGES[locale]['pool.card.share'], /\{name\}.*\{symbol\}/);
    // Exact, cut and never rounded up: 1.0999999, never 1.1.
    assert.ok(words.includes(`${MESSAGES[locale]['pool.oneShare']} ${number('1.0999999')} test XLM`));
    assert.equal(words.includes(`${number('1.1')} test XLM`), false);
    assert.ok(words.includes(`${MESSAGES[locale]['pool.inPool']} 110 test XLM`));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.sharesInAll']} 100 `));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.card.owner']} ${shortAddress(OWNER)}`));
    assert.match(html, new RegExp(`<dd title="${OWNER}">`));
    assert.ok(words.includes(MESSAGES[locale]['pool.card.rounding']));
    assert.equal(words.includes(MESSAGES[locale]['pool.card.empty']), false);
    assert.equal(words.includes(t('pool.card.rest', locale, { rest: '110 test XLM' })), false);
    assert.equal(button(html, MESSAGES[locale]['pool.readAgain']).resting, false);
    assert.equal(html.includes(TEST_MONEY_CONTRACT), false);
  });

  test(`${locale}: a pool nobody has put anything into says so, and its “Read again” rests while a press is underway`, () => {
    const empty = poolCardView(true, { ...FACTS, money: BigInt(0), shares: BigInt(0), oneShareWorth: XLM });
    const html = poolCard(locale, empty, true);
    const words = text(html);
    assert.ok(words.includes(MESSAGES[locale]['pool.card.empty']));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.inPool']} 0 test XLM`));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.oneShare']} 1 test XLM`));
    assert.equal(button(html, MESSAGES[locale]['pool.readAgain']).resting, true);
    assert.equal(words.includes(t('pool.card.rest', locale, { rest: '0 test XLM' })), false);
  });

  test(`${locale}: a pool that everyone left, with test XLM still in it, says why one share is not worth 1 test XLM there`, () => {
    // What the contract's own tests hold after the only saver took out everything: one smallest part stays, and one share reads 2 test XLM.
    const left = poolCardView(true, { ...FACTS, money: BigInt(1), shares: BigInt(0), oneShareWorth: BigInt(2) * XLM });
    const html = poolCard(locale, left);
    const words = text(html);
    assert.ok(words.includes(`${MESSAGES[locale]['pool.oneShare']} 2 test XLM`));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.sharesInAll']} 0 `));
    // The line names the test XLM that stayed, and that it sets the value the next shares start at.
    assert.ok(words.includes(t('pool.card.rest', locale, { rest: `${number('0.0000001')} test XLM` })));
    assert.equal(words.includes(MESSAGES[locale]['pool.card.empty']), false, 'a pool that holds test XLM is not called empty');
    assert.doesNotMatch(html, /role="alert"|text-destructive/);
  });

  test(`${locale}: while the pool is read the card says so; a reading that failed says why and offers “Try again”`, () => {
    const reading = poolCard(locale, poolCardView(true, null));
    assert.ok(shows(reading, MESSAGES[locale]['pool.card.reading']));
    assert.match(reading, /role="status"/);
    assert.deepEqual(buttons(reading), []);
    // The tank keeps its place with nothing in it: no water, and no dashed line lying on its floor.
    assert.match(reading, /<div aria-hidden="true" class="pool-gauge">/);
    assert.deepEqual([...shapes(reading, 'pool-gauge-part'), ...shapes(reading, 'pool-gauge-start')], []);

    for (const reason of ['unreachable', 'busy', 'unexpected-answer', 'contract-archived']) {
      const html = poolCard(locale, poolCardView(true, { ok: false, reason }));
      assert.match(html, /role="alert"/);
      assert.ok(shows(html, problemWords(reason, locale)), `${locale} ${reason}`);
      assert.equal(button(html, MESSAGES[locale]['wallet.tryAgain']).resting, false);
      assert.equal(shows(html, MESSAGES[locale]['pool.oneShare']), false);
      assert.match(html, /<div aria-hidden="true" class="pool-gauge">/);
      assert.deepEqual([...shapes(html, 'pool-gauge-part'), ...shapes(html, 'pool-gauge-start')], []);
    }
  });

  test(`${locale}: after the test network was cleared, the card says the pool is gone and how to start again, as a state and not an alarm`, () => {
    const html = poolCard(locale, poolCardView(true, { ok: false, reason: 'contract-not-found' }));
    assert.ok(shows(html, MESSAGES[locale]['pool.card.gone']));
    assert.doesNotMatch(html, /role="alert"|text-destructive/);
    assert.equal(button(html, MESSAGES[locale]['wallet.checkAgain']).resting, false);
    assert.equal(shows(html, MESSAGES[locale]['pool.oneShare']), false);
    assert.match(html, /<div aria-hidden="true" class="pool-gauge">/);
    assert.deepEqual([...shapes(html, 'pool-gauge-part'), ...shapes(html, 'pool-gauge-start')], []);
  });
}

/* ------------------------------------------------------------------------ */
/* The wallet card                                                          */
/* ------------------------------------------------------------------------ */

for (const locale of BOTH) {
  test(`${locale}: while it looks for Varial, the wallet card only says so`, () => {
    const html = walletCard(locale, hold({ kind: 'checking' }));
    assert.ok(shows(html, MESSAGES[locale]['wallet.checking']));
    assert.deepEqual(buttons(html), []);
    assert.equal(shows(html, CHILD_WORDS), false);
  });

  test(`${locale}: inside Tellop’s preview the wallet card says, in one line, to open the app in a browser, and offers nothing to press`, () => {
    const html = walletCard(locale, hold({ kind: 'preview' }));
    assert.ok(shows(html, problemWords('open-in-browser', locale)));
    assert.deepEqual(buttons(html), []);
    assert.deepEqual(links(html), []);
    assert.equal(shows(html, CHILD_WORDS), false);
  });

  test(`${locale}: with no wallet in the browser, the card says so, rests its Connect button and links to Varial`, () => {
    const html = walletCard(locale, hold({ kind: 'missing' }));
    assert.ok(shows(html, problemWords('wallet-missing', locale)));
    assert.equal(button(html, MESSAGES[locale]['wallet.connect']).resting, true);
    assert.deepEqual(links(html), [{ href: 'https://varialwallet.com/', safe: true, words: MESSAGES[locale]['wallet.getFreighter'] }]);
    assert.equal(shows(html, CHILD_WORDS), false);
  });

  test(`${locale}: with a wallet that is not connected, the card offers Connect; after a “no” in Varial it says so and offers it again`, () => {
    const ready = walletCard(locale, hold({ kind: 'ready', problem: null }));
    assert.equal(button(ready, MESSAGES[locale]['wallet.connect']).resting, false);
    assert.doesNotMatch(ready, /role="alert"/);
    assert.equal(shows(ready, CHILD_WORDS), false);

    for (const reason of ['declined', 'wallet-locked', 'unexpected-answer']) {
      const html = walletCard(locale, hold({ kind: 'ready', problem: reason }));
      assert.match(html, /role="alert"/);
      assert.ok(shows(html, problemWords(reason, locale)), `${locale} ${reason}`);
      assert.equal(button(html, MESSAGES[locale]['wallet.connect']).resting, false);
    }
  });

  test(`${locale}: while Varial is asked, the Connect button rests and says what it waits for, and after a while where Varial is`, () => {
    const soon = walletCard(locale, hold({ kind: 'connecting' }, { connectWait: { stage: 'connecting', slow: false } }));
    assert.deepEqual(buttons(soon), [{ words: MESSAGES[locale]['wallet.connecting'], resting: true, type: 'button', kit: true }]);
    assert.ok(shows(soon, MESSAGES[locale]['wallet.freighterOpening']));
    assert.equal(shows(soon, MESSAGES[locale]['wallet.freighterWhere']), false);

    const later = walletCard(locale, hold({ kind: 'connecting' }, { connectWait: { stage: 'connecting', slow: true } }));
    assert.ok(shows(later, MESSAGES[locale]['wallet.freighterOpening']));
    assert.ok(shows(later, MESSAGES[locale]['wallet.freighterWhere']));
    assert.equal(shows(later, CHILD_WORDS), false);
  });

  test(`${locale}: a wallet on another network is told to switch to the test network, and nothing of the pool is offered to it`, () => {
    const html = walletCard(locale, hold({ kind: 'wrong-network', address: SAVER, busy: false }));
    assert.ok(shows(html, MESSAGES[locale]['wallet.wrongNetwork']));
    assert.ok(shows(html, shortAddress(SAVER)));
    assert.deepEqual(buttons(html), [{ words: MESSAGES[locale]['wallet.checkAgain'], resting: false, type: 'button', kit: true }]);
    assert.equal(shows(html, CHILD_WORDS), false);

    const busy = walletCard(locale, hold({ kind: 'wrong-network', address: SAVER, busy: true }, { connectWait: { stage: 'connecting', slow: false } }));
    assert.deepEqual(buttons(busy), [{ words: MESSAGES[locale]['wallet.connecting'], resting: true, type: 'button', kit: true }]);
  });

  test(`${locale}: a connected wallet shows its short address, its test XLM being read, a way to change wallets, and its part of the pool`, () => {
    const html = walletCard(locale, hold(CONNECTED));
    assert.ok(shows(html, `${MESSAGES[locale]['wallet.address']} ${shortAddress(SAVER)}`));
    assert.match(html, new RegExp(`title="${SAVER}"`));
    assert.equal(text(html).includes(SAVER), false, 'the whole address is a title, not words on the page');
    assert.ok(shows(html, MESSAGES[locale]['wallet.balanceReading']));
    assert.equal(button(html, MESSAGES[locale]['wallet.connectAgain']).resting, false);
    assert.ok(shows(html, MESSAGES[locale]['wallet.connectAgainHint']));
    assert.equal(buttons(html).some((candidate) => candidate.words === MESSAGES[locale]['wallet.getTestMoney']), false);
    assert.ok(shows(html, CHILD_WORDS));
  });

  test(`${locale}: a connected wallet with no test XLM is told so and offered free test XLM, the kit’s way`, () => {
    const html = walletCard(locale, hold(CONNECTED, { balance: { kind: 'not-funded' } }));
    assert.ok(shows(html, `${MESSAGES[locale]['wallet.balance']} 0 test XLM`));
    assert.ok(shows(html, problemWords('not-funded', locale)));
    assert.equal(button(html, MESSAGES[locale]['wallet.getTestMoney']).resting, false);

    // While the free test XLM is on its way, every wallet button rests and the pressed one says what it does.
    const waiting = walletCard(locale, hold(CONNECTED, { balance: { kind: 'not-funded' }, busy: true, fundingWait: { stage: 'funding', slow: false } }));
    assert.equal(button(waiting, MESSAGES[locale]['wallet.gettingTestMoney']).resting, true);
    assert.equal(button(waiting, MESSAGES[locale]['wallet.connectAgain']).resting, true);
  });

  test(`${locale}: a connected wallet with test XLM shows how much, in the reader’s number style, and no offer of free test XLM`, () => {
    const html = walletCard(locale, hold(CONNECTED, { balance: { kind: 'funded', testMoney: '9999.5000000' } }));
    assert.ok(shows(html, `${MESSAGES[locale]['wallet.balance']} ${locale === 'tr' ? '9.999,5' : '9,999.5'} test XLM`));
    assert.equal(shows(html, problemWords('not-funded', locale)), false);
    assert.equal(buttons(html).some((candidate) => candidate.words === MESSAGES[locale]['wallet.getTestMoney']), false);
  });

  test(`${locale}: after free test XLM arrived the card says so; a try that failed says why`, () => {
    const done = walletCard(locale, hold(CONNECTED, { balance: { kind: 'funded', testMoney: '10000.0000000' }, fundingOutcome: { look: 'done', words: t('wallet.funded', locale), hash: HASH } }));
    assert.ok(shows(done, MESSAGES[locale]['wallet.funded']));
    assert.deepEqual(links(done), [{ href: `https://stellar.expert/explorer/testnet/tx/${HASH}`, safe: true, words: MESSAGES[locale]['wallet.seeOnExplorer'] }]);

    const failed = walletCard(locale, hold(CONNECTED, { balance: { kind: 'not-funded' }, fundingOutcome: { look: 'failed', words: problemWords('unreachable', locale), hash: null } }));
    assert.match(failed, /role="alert"/);
    assert.ok(shows(failed, problemWords('unreachable', locale)));
    assert.deepEqual(links(failed), []);
    assert.equal(button(failed, MESSAGES[locale]['wallet.getTestMoney']).resting, false);
  });

  test(`${locale}: when the wallet’s test XLM cannot be read, the card says why and offers “Try again”`, () => {
    const html = walletCard(locale, hold(CONNECTED, { balance: { kind: 'problem', reason: 'unreachable' } }));
    assert.match(html, /role="alert"/);
    assert.ok(shows(html, problemWords('unreachable', locale)));
    assert.equal(button(html, MESSAGES[locale]['wallet.tryAgain']).resting, false);
    assert.equal(buttons(html).some((candidate) => candidate.words === MESSAGES[locale]['wallet.getTestMoney']), false);
  });
}

test('what a connect attempt leads to: connected, another network, no wallet, the preview, or ready with the reason', () => {
  assert.deepEqual(afterConnect({ ok: true, address: SAVER }), { kind: 'connected', address: SAVER });
  assert.deepEqual(afterConnect({ ok: false, reason: 'wrong-network', address: SAVER }), { kind: 'wrong-network', address: SAVER, busy: false });
  assert.deepEqual(afterConnect({ ok: false, reason: 'wallet-missing' }), { kind: 'missing' });
  assert.deepEqual(afterConnect({ ok: false, reason: 'open-in-browser' }), { kind: 'preview' });
  assert.deepEqual(afterConnect({ ok: false, reason: 'declined' }), { kind: 'ready', problem: 'declined' });
});

/* ------------------------------------------------------------------------ */
/* The saver's part and the owner's card                                    */
/* ------------------------------------------------------------------------ */

function saverPart(locale, view, more = {}) {
  const html = draw(
    createElement(SaverPart, {
      view,
      locale,
      contractId: CONTRACT_ID,
      wallet: SAVER,
      funded: true,
      held: BigInt(125) * XLM,
      busy: false,
      onBusy: noop,
      onChanged: noop,
      onReadAgain: noop,
      ...more,
    }),
  );
  assertKitOnly(html, `saver part ${view.kind} ${locale}`);
  return html;
}

/** A saver with 60 shares after the reward: worth 65.9999999 test XLM, as the contract's own tests hold. */
const HOLDS_SHARES = Object.freeze({ kind: 'shown', shares: BigInt(60) * SHARE, worth: BigInt(659_999_999), shareDecimals: DECIMALS, takeOut: 'open' });
const HOLDS_NONE = Object.freeze({ kind: 'shown', shares: BigInt(0), worth: BigInt(0), shareDecimals: DECIMALS, takeOut: 'no-shares' });
/** A saver left with 9,090 share units, worth less than the smallest part of a test XLM (the contract's own tests hold this saver). */
const HOLDS_SLIVER = Object.freeze({ kind: 'shown', shares: BigInt(9_090), worth: BigInt(0), shareDecimals: DECIMALS, takeOut: 'worth-nothing' });

for (const locale of BOTH) {
  const number = (english) => (locale === 'tr' ? english.replace('.', ',') : english);

  test(`${locale}: before the pool is published, or while it cannot be read, the saver’s part only says what it waits for`, () => {
    const unpublished = saverPart(locale, { kind: 'waits-for-publish' }, { contractId: null });
    assert.equal(text(unpublished).trim(), MESSAGES[locale]['pool.yours.waitsForPublish']);
    const unread = saverPart(locale, { kind: 'waits-for-pool' });
    assert.equal(text(unread).trim(), MESSAGES[locale]['pool.yours.waitsForPool']);
    const reading = saverPart(locale, { kind: 'reading' });
    assert.equal(text(reading).trim(), MESSAGES[locale]['pool.yours.reading']);
    for (const html of [unpublished, unread, reading]) {
      assert.deepEqual(buttons(html), []);
      assert.deepEqual(inputs(html), []);
    }
  });

  test(`${locale}: when the wallet’s shares cannot be read, the saver’s part says why and offers “Try again”, with no form`, () => {
    const html = saverPart(locale, { kind: 'problem', problem: { ok: false, reason: 'busy' } });
    assert.match(html, /role="alert"/);
    assert.ok(shows(html, problemWords('busy', locale)));
    assert.deepEqual(buttons(html).map((candidate) => candidate.words), [MESSAGES[locale]['wallet.tryAgain']]);
    assert.deepEqual(inputs(html), []);
  });

  test(`${locale}: “Try again” on the wallet’s shares asks for a reading that says it is reading, not the quiet “Read again”`, () => {
    // This part keeps nothing of its own, so it can be asked what it draws and its one button pressed by hand.
    const pressed = [];
    const drawn = SaverPart({
      view: { kind: 'problem', problem: { ok: false, reason: 'busy' } },
      locale,
      contractId: CONTRACT_ID,
      wallet: SAVER,
      funded: true,
      held: BigInt(0),
      busy: false,
      onBusy: noop,
      onChanged: () => pressed.push('changed'),
      onReadAgain: () => pressed.push('read-again'),
      onTryAgain: () => pressed.push('try-again'),
    });
    const [, tryAgain] = drawn.props.children;
    assert.equal(tryAgain.props.children, MESSAGES[locale]['wallet.tryAgain']);
    tryAgain.props.onClick();
    assert.deepEqual(pressed, ['try-again']);
  });

  test(`${locale}: a saver with shares and test XLM sees the shares, their worth now, and both forms; only “Put in” and “Take out” send a form`, () => {
    const html = saverPart(locale, HOLDS_SHARES);
    const words = text(html);
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.shares']} 60 `));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.worth']} ${number('65.9999999')} test XLM`));
    for (const key of ['pool.yours.title', 'pool.putIn.title', 'pool.putIn.amount', 'pool.putIn.hint', 'pool.takeOut.title', 'pool.takeOut.shares', 'pool.takeOut.hint']) {
      assert.ok(words.includes(MESSAGES[locale][key]), `${locale}: ${key}`);
    }
    // The page checks a typed number itself, in the reader's language, so the browser's own check is off.
    assert.equal(html.match(/<form class="pool-form" novalidate="">/gi)?.length, 2);
    assert.deepEqual(inputs(html), [{ resting: false, kit: true }, { resting: false, kit: true }]);
    assert.deepEqual(buttons(html), [
      { words: MESSAGES[locale]['pool.readAgain'], resting: false, type: 'button', kit: true },
      { words: MESSAGES[locale]['pool.putIn.action'], resting: false, type: 'submit', kit: true },
      { words: MESSAGES[locale]['pool.takeOut.action'], resting: false, type: 'submit', kit: true },
      { words: MESSAGES[locale]['pool.takeOut.all'], resting: false, type: 'button', kit: true },
    ]);
    assert.equal(words.includes(MESSAGES[locale]['pool.yours.none']), false);
    // Nothing is typed for the person, and no number is refused before a press.
    assert.doesNotMatch(html, /role="alert"|aria-invalid="true"/);
    assert.deepEqual(links(html), []);
  });

  test(`${locale}: a saver with no shares can put in, and the take-out form rests and says why`, () => {
    const html = saverPart(locale, HOLDS_NONE);
    const words = text(html);
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.shares']} 0 `));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.worth']} 0 test XLM`));
    assert.ok(words.includes(MESSAGES[locale]['pool.yours.none']));
    assert.deepEqual(inputs(html), [{ resting: false, kit: true }, { resting: true, kit: true }]);
    assert.equal(button(html, MESSAGES[locale]['pool.putIn.action']).resting, false);
    assert.equal(button(html, MESSAGES[locale]['pool.takeOut.action']).resting, true);
    assert.equal(button(html, MESSAGES[locale]['pool.takeOut.all']).resting, true);
    assert.equal(words.includes(MESSAGES[locale]['pool.yours.worthNothing']), false);
  });

  test(`${locale}: a saver left with a sliver of a share worth nothing can put in, and the take-out form rests and says why`, () => {
    const html = saverPart(locale, HOLDS_SLIVER);
    const words = text(html);
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.shares']} 0 `));
    assert.ok(words.includes(`${MESSAGES[locale]['pool.yours.worth']} 0 test XLM`));
    // Every press would be refused (the pool pays nothing for these shares), so nothing can be pressed, and the reason is on screen.
    assert.ok(words.includes(MESSAGES[locale]['pool.yours.worthNothing']));
    assert.equal(words.includes(MESSAGES[locale]['pool.yours.none']), false);
    assert.deepEqual(inputs(html), [{ resting: false, kit: true }, { resting: true, kit: true }]);
    assert.equal(button(html, MESSAGES[locale]['pool.putIn.action']).resting, false);
    assert.equal(button(html, MESSAGES[locale]['pool.takeOut.action']).resting, true);
    assert.equal(button(html, MESSAGES[locale]['pool.takeOut.all']).resting, true);
  });

  test(`${locale}: a wallet with no test XLM sees its shares and no form; while a press is underway every button rests`, () => {
    const unfunded = saverPart(locale, HOLDS_SHARES, { funded: false, held: BigInt(0) });
    assert.ok(shows(unfunded, `${MESSAGES[locale]['pool.yours.shares']} 60 `));
    assert.doesNotMatch(unfunded, /<form\b/);
    assert.deepEqual(inputs(unfunded), []);
    assert.deepEqual(buttons(unfunded).map((candidate) => candidate.words), [MESSAGES[locale]['pool.readAgain']]);

    const busy = saverPart(locale, HOLDS_SHARES, { busy: true });
    assert.equal(buttons(busy).length, 4);
    assert.deepEqual(buttons(busy).filter((candidate) => !candidate.resting), []);
  });
}

for (const locale of BOTH) {
  test(`${locale}: each form hands its box its own check and words, and “Take out everything” sends the exact share units the wallet holds`, () => {
    // The three forms keep nothing of their own, so each can be asked what it hands to its box and buttons.
    const common = { locale, contractId: CONTRACT_ID, wallet: SAVER, busy: false, onBusy: noop, onChanged: noop };
    // The contract's own tests hold this saver: 10 shares and 9,090 share units, shown as 10.
    const held = BigInt('100000000009090');

    const takeOut = TakeOutForm({ ...common, shares: held, shareDecimals: DECIMALS, state: 'open' }).props;
    assert.equal(takeOut.rest, null);
    assert.deepEqual({ words: takeOut.whole.words, value: takeOut.whole.value }, { words: MESSAGES[locale]['pool.takeOut.all'], value: held });
    // Every share the page shows means all of them; one shown part more is refused on the page, in words about shares.
    assert.deepEqual(takeOut.check('10'), { ok: true, value: held });
    assert.deepEqual(takeOut.check(locale === 'tr' ? '10,0000001' : '10.0000001'), { ok: false, problem: 'more-than-shares' });
    assert.equal(takeOut.problemWords('more-than-shares', locale), MESSAGES[locale]['pool.refusal.notEnoughShares']);
    assert.equal(takeOut.problemWords('empty', locale), MESSAGES[locale]['pool.shares.empty']);
    assert.equal(takeOut.problemWords('not-positive', locale), MESSAGES[locale]['pool.shares.notPositive']);
    assert.equal(takeOut.doneWords(BigInt(10) * SHARE), t('pool.takeOut.done', locale, { count: '10' }));
    // Why it rests, for each state the page knows.
    assert.equal(TakeOutForm({ ...common, shares: BigInt(0), shareDecimals: DECIMALS, state: 'no-shares' }).props.rest, MESSAGES[locale]['pool.yours.none']);
    assert.equal(TakeOutForm({ ...common, shares: BigInt(9_090), shareDecimals: DECIMALS, state: 'worth-nothing' }).props.rest, MESSAGES[locale]['pool.yours.worthNothing']);

    // A put-in is checked against the wallet's test XLM, in words about an amount, and has no second button.
    const putIn = PutInForm({ ...common, held: BigInt(5) * XLM }).props;
    assert.equal(putIn.rest, null);
    assert.equal(putIn.whole, undefined);
    assert.deepEqual(putIn.check('5'), { ok: true, value: BigInt(5) * XLM });
    assert.deepEqual(putIn.check(locale === 'tr' ? '5,0000001' : '5.0000001'), { ok: false, problem: 'more-than-wallet' });
    assert.equal(putIn.problemWords('more-than-wallet', locale), MESSAGES[locale]['pool.refusal.notEnoughTestMoney']);
    assert.equal(putIn.problemWords('empty', locale), MESSAGES[locale]['wallet.amountEmpty']);
    assert.equal(putIn.doneWords(BigInt(5) * XLM), t('pool.putIn.done', locale, { amount: '5 test XLM' }));

    // A reward is checked the same way, and rests with the contract's own words while the pool takes none.
    const reward = RewardForm({ ...common, wallet: OWNER, held: BigInt(5) * XLM, poolTakesReward: true }).props;
    assert.equal(reward.rest, null);
    assert.equal(reward.whole, undefined);
    assert.deepEqual(reward.check('5'), { ok: true, value: BigInt(5) * XLM });
    assert.equal(reward.problemWords('empty', locale), MESSAGES[locale]['wallet.amountEmpty']);
    assert.equal(RewardForm({ ...common, wallet: OWNER, held: null, poolTakesReward: false }).props.rest, MESSAGES[locale]['pool.refusal.lessThanOneShare']);
  });
}

function ownerCard(locale, more = {}) {
  const html = draw(
    createElement(OwnerCard, { locale, contractId: CONTRACT_ID, wallet: OWNER, funded: true, held: BigInt(125) * XLM, poolTakesReward: true, busy: false, onBusy: noop, onChanged: noop, ...more }),
  );
  assertKitOnly(html, `owner card ${locale}`);
  assert.ok(shows(html, MESSAGES[locale]['pool.owner.title']) && shows(html, MESSAGES[locale]['pool.owner.intro']));
  return html;
}

for (const locale of BOTH) {
  test(`${locale}: the owner’s card offers the reward; it rests and says why while the pool takes none, and says what it waits for with no test XLM`, () => {
    const html = ownerCard(locale);
    for (const key of ['pool.reward.title', 'pool.reward.amount', 'pool.reward.hint']) assert.ok(shows(html, MESSAGES[locale][key]), key);
    assert.deepEqual(inputs(html), [{ resting: false, kit: true }]);
    assert.deepEqual(buttons(html), [{ words: MESSAGES[locale]['pool.reward.action'], resting: false, type: 'submit', kit: true }]);
    assert.equal(shows(html, MESSAGES[locale]['pool.refusal.lessThanOneShare']), false);
    assert.equal(shows(html, MESSAGES[locale]['pool.owner.needsTestMoney']), false);

    // Savers hold less than one whole share in all: the contract would refuse, so the form rests with the refusal's own words.
    const nobody = ownerCard(locale, { poolTakesReward: false });
    assert.ok(shows(nobody, MESSAGES[locale]['pool.refusal.lessThanOneShare']));
    assert.deepEqual(inputs(nobody), [{ resting: true, kit: true }]);
    assert.deepEqual(buttons(nobody), [{ words: MESSAGES[locale]['pool.reward.action'], resting: true, type: 'submit', kit: true }]);

    // No test XLM in the owner's wallet (or not read yet): no form, and one line that says what the card waits for.
    const unfunded = ownerCard(locale, { funded: false, held: BigInt(0) });
    assert.doesNotMatch(unfunded, /<form\b/);
    assert.deepEqual(buttons(unfunded), []);
    assert.ok(shows(unfunded, MESSAGES[locale]['pool.owner.needsTestMoney']));

    assert.equal(button(ownerCard(locale, { busy: true }), MESSAGES[locale]['pool.reward.action']).resting, true);
  });
}

/* ------------------------------------------------------------------------ */
/* A press underway, and how it ended                                       */
/* ------------------------------------------------------------------------ */

for (const locale of BOTH) {
  test(`${locale}: a pressed button says each step it is on, with a working mark, and where Varial is when approving takes long`, () => {
    const pressed = (wait) => draw(createElement(WaitButton, { wait, locale, busy: wait !== null, type: 'submit' }, 'at rest'));

    const resting = pressed(null);
    assert.deepEqual(buttons(resting), [{ words: 'at rest', resting: false, type: 'submit', kit: true }]);
    assert.doesNotMatch(resting, /<svg\b/);

    const steps = { preparing: 'wallet.stepPreparing', approving: 'wallet.stepApprove', sending: 'wallet.stepSending' };
    for (const [stage, key] of Object.entries(steps)) {
      const html = pressed({ stage, slow: false });
      assert.deepEqual(buttons(html), [{ words: MESSAGES[locale][key], resting: true, type: 'submit', kit: true }], `${locale} ${stage}`);
      // The working mark is for the eye only: the words say what happens.
      assert.match(html, /<svg\b[^>]*aria-hidden="true"/);
      assert.doesNotMatch(html, /<svg\b[^>]*role=/);
      assert.equal(shows(html, MESSAGES[locale]['wallet.freighterOpening']), stage === 'approving');
      assert.equal(shows(html, MESSAGES[locale]['wallet.freighterWhere']), false);
    }
    const long = pressed({ stage: 'approving', slow: true });
    assert.ok(shows(long, MESSAGES[locale]['wallet.freighterOpening']) && shows(long, MESSAGES[locale]['wallet.freighterWhere']));
    // The steps read differently from each other.
    assert.equal(new Set(Object.values(steps).map((key) => MESSAGES[locale][key])).size, 3);
  });

  test(`${locale}: how a press ended is said as done, as still on its way with “Check again”, or as a failure`, () => {
    const line = (outcome, more = {}) => draw(createElement(OutcomeLine, { outcome, locale, ...more }));
    assert.equal(line(null), '');

    const done = line({ look: 'done', words: t('pool.putIn.done', locale, { amount: '5 test XLM' }), hash: null });
    assert.match(done, /role="status"/);
    assert.ok(shows(done, t('pool.putIn.done', locale, { amount: '5 test XLM' })));
    assert.doesNotMatch(done, /role="alert"|text-destructive/);

    const pending = { look: 'pending', words: problemWords('still-pending', locale), hash: null };
    const waiting = line(pending, { onCheckAgain: noop });
    assert.match(waiting, /role="status"/);
    assert.doesNotMatch(waiting, /role="alert"|text-destructive/);
    assert.ok(shows(waiting, problemWords('still-pending', locale)));
    assert.deepEqual(buttons(waiting), [{ words: MESSAGES[locale]['wallet.checkAgain'], resting: false, type: 'button', kit: true }]);
    assert.equal(button(line(pending, { onCheckAgain: noop, busy: true }), MESSAGES[locale]['wallet.checkAgain']).resting, true);
    assert.deepEqual(buttons(line(pending)), []);

    const failed = line({ look: 'failed', words: MESSAGES[locale]['pool.refusal.tooSmallForAShare'], hash: null });
    assert.match(failed, /<p class="[^"]*text-destructive[^"]*" role="alert">/);
    assert.ok(shows(failed, MESSAGES[locale]['pool.refusal.tooSmallForAShare']));
    assert.deepEqual(buttons(failed), []);
  });

  test(`${locale}: a Stellar Expert link is drawn only when there is something to see, and never inside Tellop’s preview`, () => {
    // The stand-in for the preview is one the kit's own check takes for it, and only while it stands.
    assert.equal(typeof PREVIEW_PROTOCOL, 'string');
    assert.equal(insideTellopPreview(), false);
    assert.equal(insidePreview(() => insideTellopPreview()), true);
    assert.equal(insideTellopPreview(), false);
    const line = (outcome) => draw(createElement(OutcomeLine, { outcome, locale }));
    const seen = { href: `https://stellar.expert/explorer/testnet/tx/${HASH}`, safe: true, words: MESSAGES[locale]['wallet.seeOnExplorer'] };
    for (const look of ['done', 'pending', 'failed']) {
      assert.deepEqual(links(line({ look, words: 'words', hash: HASH })), [seen], `${locale} ${look}`);
      assert.deepEqual(links(line({ look, words: 'words', hash: null })), [], `${locale} ${look}`);
      // Something that is not a change's own mark makes no link.
      assert.deepEqual(links(line({ look, words: 'words', hash: 'not-one' })), [], `${locale} ${look}`);
      assert.deepEqual(insidePreview(() => links(line({ look, words: 'words', hash: HASH }))), [], `${locale} ${look} in the preview`);
    }
  });
}

/* ------------------------------------------------------------------------ */
/* The words, and what the page is built from                               */
/* ------------------------------------------------------------------------ */

/** The app's own page files: every `.ts` and `.tsx` file in `app/`. */
const PAGE_FILES = readdirSync(new URL('../app/', import.meta.url))
  .filter((name) => /\.tsx?$/.test(name))
  .sort();
const pageSource = (name) => readFileSync(new URL(`../app/${name}`, import.meta.url), 'utf8');
const ALL_PAGE_SOURCE = PAGE_FILES.map(pageSource).join('\n');

/** The words this app adds to the kit's: every `pool.` key, its name and its line, and the two it adds to the wallet card. */
const OWN_KEYS = Object.keys(MESSAGES.en).filter((key) => key.startsWith('pool.') || key === 'app.title' || key === 'app.tagline' || key.startsWith('wallet.connectAgain'));

test('every word the page files look up is there in English and in Turkish, with the same places to fill in', () => {
  const lookedUp = new Set([...ALL_PAGE_SOURCE.matchAll(/['"]((?:pool|app|wallet|stellar|amount|notes)\.[A-Za-z0-9.]+)['"]/g)].map((match) => match[1]));
  assert.ok(lookedUp.size > 80, `only ${lookedUp.size} keys were found in the page files`);
  const places = (words) => [...words.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const key of lookedUp) {
    for (const locale of BOTH) {
      assert.equal(typeof MESSAGES[locale][key], 'string', `${locale} has no words for ${key}`);
      assert.ok(MESSAGES[locale][key].trim().length > 0, `${locale} ${key} is empty`);
    }
    assert.deepEqual(places(MESSAGES.tr[key]), places(MESSAGES.en[key]), key);
  }
  assert.deepEqual(Object.keys(MESSAGES.tr).sort(), Object.keys(MESSAGES.en).sort());
});

test('every word this app adds is used by a page file, and reads in Turkish as Turkish', () => {
  assert.ok(OWN_KEYS.length > 70, `only ${OWN_KEYS.length} of the app's own keys were found`);
  for (const key of OWN_KEYS) {
    if (key !== 'app.tagline' && key !== 'app.title') assert.ok(ALL_PAGE_SOURCE.includes(`'${key}'`), `${key} is written in no page file`);
    // The four values' names are Tellop's own labels, which it draws the same in every language.
    if (VALUE_WORDS.includes(key)) assert.equal(MESSAGES.tr[key], MESSAGES.en[key], `${key} must read as Tellop draws it`);
    else assert.notEqual(MESSAGES.tr[key], MESSAGES.en[key], `${key} reads the same in Turkish as in English`);
  }
  assert.ok(pageSource('pool-first-page.tsx').includes('\'app.title\'') && pageSource('pool-first-page.tsx').includes('\'app.tagline\''));
  assert.equal(MESSAGES.en['app.title'], 'Savings Pool');
  assert.equal(MESSAGES.tr['app.title'], 'Birikim Havuzu');
});

test('the app’s own words keep to plain words: nothing from inside Stellar, no promise about the contract, no other network, no currency sign', () => {
  const inside = /transaction|\bhash|xdr|soroban|stroop|lumen|horizon|friendbot|\btokens?\b|smart contract|\bledger|\bgas\b|blockchain|\bmint|\bburn|deploy|\bwasm|işlem|jeton|akıllı sözleşme|blok zinciri/i;
  const promise = /\baudit|\breviewed|\bverified|\bchecked\b|\bsafe\b|\bsecure|\bguarantee|\bapproved by|\btrusted|denetlen|doğrulanmış|güvenli|garanti|onaylı/i;
  const otherNetwork = /mainnet|main network|public network|real network|ana ağ|gerçek ağ/i;
  const sign = /[$€£₺¥]/;
  const developer = /\b(table|column|migration|sql|schema|constraint|index|rollback|branch|commit|merge|row|backfill|snapshot|tablo|sütun)\b/i;
  for (const locale of BOTH) {
    for (const key of OWN_KEYS) {
      const words = MESSAGES[locale][key];
      for (const [what, pattern] of Object.entries({ inside, promise, otherNetwork, sign, developer })) {
        assert.doesNotMatch(words, pattern, `${locale} ${key} (${what}): ${words}`);
      }
    }
  }
});

test('every amount the app’s own words name is test XLM, and the app says the money is test money', () => {
  for (const locale of BOTH) {
    for (const key of OWN_KEYS) {
      // "XLM" never stands alone: it is always "test XLM".
      const words = MESSAGES[locale][key];
      assert.equal((words.match(/XLM/g) ?? []).length, (words.match(/test XLM/gi) ?? []).length, `${locale} ${key}: ${words}`);
    }
    assert.match(MESSAGES[locale]['stellar.testMoneyApp'], /test XLM/);
  }
});

test('the four values are named as Tellop’s Stellar page draws them from the values file’s keys, and the test money’s address comes from the kit’s own constant', () => {
  // Only the names are held: what the file holds changes as a person fills the values in, and Get empties its addresses.
  assert.deepEqual(VALUE_KEYS, ['owner', 'money_contract', 'share_name', 'share_symbol']);
  assert.equal(asTellopNamesIt('ticket_price'), 'Ticket price');
  for (const locale of BOTH) {
    assert.deepEqual(VALUE_WORDS.map((key) => MESSAGES[locale][key]), VALUE_KEYS.map(asTellopNamesIt), locale);
  }
  // No page file names a value by its raw key.
  for (const key of VALUE_KEYS.filter((candidate) => candidate.includes('_'))) assert.equal(ALL_PAGE_SOURCE.includes(key), false, key);
  // The address is handed down from the kit's constant, never typed into a page file.
  assert.match(TEST_MONEY_CONTRACT, /^C[A-Z2-7]{55}$/);
  assert.equal(ALL_PAGE_SOURCE.includes(TEST_MONEY_CONTRACT), false);
  assert.match(pageSource('pool-first-page.tsx'), /import \{ TEST_MONEY_CONTRACT \} from '\.\.\/lib\/stellar\/deployment\.ts';/);
  assert.match(pageSource('pool-first-page.tsx'), /testMoneyContract=\{TEST_MONEY_CONTRACT\}/);
  // Tellop's own words for its publish button, as the card quotes them.
  assert.ok(MESSAGES.en['pool.setup.intro'].includes('\u201cPublish my app\u2019s contract to the test network\u201d'));
  assert.ok(MESSAGES.tr['pool.setup.intro'].includes('\u201cS\u00f6zle\u015fmeyi test a\u011f\u0131nda yay\u0131mla\u201d'));
});

test('the limits the card tells for the share’s two names are the contract’s own, and both lines say how a Turkish letter counts', () => {
  const contract = readFileSync(new URL('../contracts/pool/src/lib.rs', import.meta.url), 'utf8');
  const most = (name) => /^const (\w+): u32 = (\d+);$/m.exec(contract.slice(contract.indexOf(`const ${name}:`)))?.[2];
  assert.equal(most('SHARE_NAME_MOST'), '32');
  assert.equal(most('SHARE_SYMBOL_MOST'), '12');
  for (const locale of BOTH) {
    assert.ok(MESSAGES[locale]['pool.setup.shareName'].includes(most('SHARE_NAME_MOST')), locale);
    assert.ok(MESSAGES[locale]['pool.setup.shareSymbol'].includes(most('SHARE_SYMBOL_MOST')), locale);
    // The contract counts bytes, and a letter such as ş or ı is two: a short name of 7 such letters would be refused at publish.
    // So each line says, after its number, how such a letter counts, in the same words.
    const afterTheNumber = (key, number) => MESSAGES[locale][key].split(number)[1];
    const said = afterTheNumber('pool.setup.shareName', most('SHARE_NAME_MOST'));
    assert.match(said, / ş .* ı .*(two|iki)/u, `${locale}: ${said}`);
    assert.equal(afterTheNumber('pool.setup.shareSymbol', most('SHARE_SYMBOL_MOST')), said, locale);
  }
});

/** Every shape of one kind in a drawn tank, as its attributes. */
function shapes(html, kind) {
  return [...html.matchAll(new RegExp(`<(?:rect|line) class="${kind}"([^>]*)>`, 'g'))].map((match) =>
    Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name, /^\d+$/.test(value) ? Number(value) : value])),
  );
}

test('the tank’s sums: its top leaves the water room to rise and changes seldom, and every part is cut, never rounded up', () => {
  // A new pool's share is worth 1 test XLM: the top is 1.5, so the water stands at two thirds.
  assert.equal(gaugeTop(XLM), (BigInt(3) * XLM) / BigInt(2));
  assert.equal(gaugeTop(BigInt(0)), (BigInt(3) * XLM) / BigInt(2));
  // The top holds until the water passes nine tenths of it, then doubles: 1.35 stays, one smallest part more moves on.
  assert.equal(gaugeTop(BigInt(13_500_000)), BigInt(15_000_000));
  assert.equal(gaugeTop(BigInt(13_500_001)), BigInt(30_000_000));
  assert.equal(gaugeTop(BigInt(27_000_001)), BigInt(60_000_000));
  // However much one share is worth, the water stays inside the tank.
  for (const worth of [BigInt(1), XLM, BigInt(2) * XLM, BigInt(1_000_000_000) * XLM, BigInt(2) ** BigInt(100)]) {
    const level = thousandths(worth, gaugeTop(worth));
    assert.ok(level >= 0 && level <= 900, `${worth}: ${level}`);
  }
  assert.equal(GAUGE_WHOLE, 1000);
  assert.equal(thousandths(BigInt(2), BigInt(3)), 666, 'cut, not rounded');
  assert.equal(thousandths(BigInt(5), BigInt(4)), 1000, 'never more than all of it');
  assert.equal(thousandths(BigInt(1), BigInt(0)), 0);
  assert.equal(thousandths(BigInt(-1), BigInt(4)), 0);

  // The pool after the reward: the water at 1.0999999 of 1.5, the line of 1 test XLM at two thirds.
  const top = BigInt(15_000_000);
  assert.deepEqual(gaugeView(FACTS.oneShareWorth, FACTS.shares, null), { top, level: 733, start: 666, filled: true, yours: null });
  assert.deepEqual(gaugeView(FACTS.oneShareWorth, FACTS.shares, BigInt(60) * SHARE), { top, level: 733, start: 666, filled: true, yours: 600 });
  assert.deepEqual(gaugeView(XLM, BigInt(0), BigInt(0)), { top, level: 666, start: 666, filled: false, yours: 0 });
  // The top it reports is the one it measured against: a grown pool says the higher top.
  assert.equal(gaugeView(BigInt(33_999_999), FACTS.shares, null).top, BigInt(60_000_000));

  // The connected wallet's width: none with no shares, all of it with every share, and between the two never too
  // narrow to see, nor so wide that the other savers' column cannot be seen.
  const yours = (shares) => gaugeView(FACTS.oneShareWorth, FACTS.shares, shares).yours;
  assert.equal(yours(BigInt(0)), 0);
  assert.equal(yours(FACTS.shares), GAUGE_WHOLE);
  assert.equal(yours(FACTS.shares + BigInt(1)), GAUGE_WHOLE);
  assert.equal(yours(BigInt(1)), 12, 'the smallest part there is can still be seen');
  assert.equal(yours(FACTS.shares / BigInt(100)), 12, 'one hundredth is drawn at the narrowest width');
  assert.equal(yours(FACTS.shares / BigInt(50)), 20, 'above the narrowest width a part is drawn as it is');
  assert.equal(yours(FACTS.shares - BigInt(1)), GAUGE_WHOLE - 12, 'all but the smallest part leaves the others a column');
});

test('the example’s two tanks are drawn to the example’s own numbers', () => {
  const { before, after } = exampleMoments();
  const html = draw(createElement(PoolExample, { locale: 'en' }));
  const cut = html.indexOf('<div class="pool-moment" data-stage="after">');
  const top = gaugeTop(after.oneShare);
  for (const [moment, drawn] of [[before, html.slice(0, cut)], [after, html.slice(cut)]]) {
    const level = thousandths(moment.oneShare, top);
    const parts = shapes(drawn, 'pool-gauge-part');
    // Each saver's column is as wide as their part of the shares, and as high as one share is worth against the one top.
    assert.deepEqual(
      parts.map((part) => ({ mark: part['data-part'], x: part.x, width: part.width, y: part.y, height: part.height })),
      [
        { mark: 'one', x: 0, width: 600, y: GAUGE_WHOLE - level, height: level },
        { mark: 'two', x: 600, width: 400, y: GAUGE_WHOLE - level, height: level },
      ],
    );
    assert.equal(BigInt(parts[0].width) * moment.shares, BigInt(GAUGE_WHOLE) * moment.savers[0].shares);
    // The dashed line stands at 1 test XLM in both tanks.
    for (const line of shapes(drawn, 'pool-gauge-start')) assert.equal(line.y1, GAUGE_WHOLE - thousandths(XLM, top));
  }
  // Nobody's width changed; the water stands higher after the reward, and only there is the reward's band drawn.
  assert.equal(thousandths(before.oneShare, top), 666);
  assert.equal(thousandths(after.oneShare, top), 733);
  assert.deepEqual(shapes(html.slice(0, cut), 'pool-gauge-reward'), []);
  assert.deepEqual(shapes(html.slice(cut), 'pool-gauge-reward').map((band) => ({ y: band.y, height: band.height, width: band.width })), [{ y: 267, height: 67, width: 1000 }]);
});

for (const locale of BOTH) {
  test(`${locale}: the pool’s tank shows the connected wallet’s own part once its shares are known, and holds no water with no shares`, () => {
    const card = (yourShares, facts = FACTS) => draw(createElement(PoolCard, { card: poolCardView(true, facts), locale, testMoneyContract: TEST_MONEY_CONTRACT, busy: false, onReadAgain: noop, yourShares }));

    // No wallet's shares known: all the savers are one column across the tank.
    const all = card(null);
    assert.deepEqual(shapes(all, 'pool-gauge-part').map((part) => [part['data-part'], part.x, part.width, part.height]), [['one', 0, 1000, 733]]);
    assert.ok(shows(all, MESSAGES[locale]['pool.gauge.savers']) && shows(all, MESSAGES[locale]['pool.gauge.start']));
    assert.equal(shows(all, MESSAGES[locale]['pool.gauge.yours']), false);
    assert.deepEqual(shapes(card(undefined), 'pool-gauge-part'), shapes(all, 'pool-gauge-part'));

    // A wallet with 60 of the 100 shares: its column first, in the second mark, six tenths wide, as high as everybody's.
    const yours = card(BigInt(60) * SHARE);
    assert.deepEqual(shapes(yours, 'pool-gauge-part').map((part) => [part['data-part'], part.x, part.width, part.height]), [['yours', 0, 600, 733], ['one', 600, 400, 733]]);
    assert.ok(shows(yours, MESSAGES[locale]['pool.gauge.yours']) && shows(yours, MESSAGES[locale]['pool.gauge.others']));
    assert.equal(shows(yours, MESSAGES[locale]['pool.gauge.savers']), false);

    // A wallet that holds every share (the first saver alone) is the only column, and the row under the tank names
    // no other saver: there is none.
    const sole = card(FACTS.shares);
    assert.deepEqual(shapes(sole, 'pool-gauge-part').map((part) => [part['data-part'], part.x, part.width, part.height]), [['yours', 0, 1000, 733]]);
    assert.ok(shows(sole, MESSAGES[locale]['pool.gauge.yours']));
    assert.equal(shows(sole, MESSAGES[locale]['pool.gauge.others']), false);
    assert.equal(shows(sole, MESSAGES[locale]['pool.gauge.savers']), false);

    // The row under the tank holds one mark for each column drawn, then the dashed line's, and no other.
    const marks = (html) => [...html.matchAll(/<span aria-hidden="true" class="pool-swatch" data-saver="([a-z]+)"><\/span>/g)].map((match) => match[1]);
    assert.deepEqual(marks(all), ['one', 'start']);
    assert.deepEqual(marks(yours), ['yours', 'one', 'start']);
    assert.deepEqual(marks(sole), ['yours', 'start']);
    for (const html of [all, yours, sole]) assert.deepEqual(marks(html).slice(0, -1), shapes(html, 'pool-gauge-part').map((part) => part['data-part']));

    // A wallet with no shares has no column, and the card does not name one.
    const none = card(BigInt(0));
    assert.deepEqual(shapes(none, 'pool-gauge-part'), shapes(all, 'pool-gauge-part'));
    assert.equal(shows(none, MESSAGES[locale]['pool.gauge.yours']), false);

    // A pool with no shares holds no water; its dashed line still says where a share starts.
    const empty = card(null, { ...FACTS, money: BigInt(0), shares: BigInt(0), oneShareWorth: XLM });
    assert.deepEqual(shapes(empty, 'pool-gauge-part'), []);
    assert.equal(shapes(empty, 'pool-gauge-start').length, 1);
    assert.equal(shows(empty, MESSAGES[locale]['pool.gauge.savers']), false);
    assert.deepEqual(marks(empty), ['start']);

    // The row says what the tank measures and the value its top stands for; when the top has doubled, it says the new one.
    const number = (english) => (locale === 'tr' ? english.replace('.', ',') : english);
    for (const html of [all, yours, sole, empty]) assert.ok(shows(html, t('pool.gauge.axes', locale, { top: `${number('1.5')} test XLM` })));
    const grown = card(null, { ...FACTS, money: BigInt(340) * XLM, oneShareWorth: BigInt(33_999_999) });
    assert.ok(shows(grown, t('pool.gauge.axes', locale, { top: '6 test XLM' })));
    assert.deepEqual(shapes(grown, 'pool-gauge-part').map((part) => part.height), [566]);
    // The tank never tells a number by itself: it is hidden from a screen reader, and the figures stand in words.
    for (const html of [all, yours, empty]) assert.match(html, /<div aria-hidden="true" class="pool-gauge">/);
  });
}

test('the page has one wallet flow, and reaches Stellar only through lib/stellar', () => {
  const imports = (name) => [...pageSource(name).matchAll(/from '([^']+)'/g)].map((match) => match[1]);
  for (const name of PAGE_FILES) {
    for (const from of imports(name)) {
      assert.doesNotMatch(from, /^@stellar\/|^@creit\.tech\/|stellar-sdk|freighter-api/, `${name} imports ${from}`);
    }
    // No page file asks the network by itself.
    assert.doesNotMatch(pageSource(name), /\bfetch\(|XMLHttpRequest|WebSocket|EventSource|setInterval\(/, name);
  }
  // Only the wallet card talks to Varial, gets free test XLM and reads a wallet's test XLM.
  const walletOnly = /\/lib\/stellar\/(freighter|friendbot|horizon)\.ts$/;
  const talkers = PAGE_FILES.filter((name) => imports(name).some((from) => walletOnly.test(from)));
  assert.deepEqual(talkers, ['wallet-card.tsx']);
  // Only the forms change the pool, and only the working area reads it.
  const using = (pattern) => PAGE_FILES.filter((name) => pattern.test(pageSource(name)));
  assert.deepEqual(using(/\b(putIn|takeOut|addReward)\(/), ['pool-forms.tsx']);
  assert.deepEqual(using(/\b(readPool|readSaver)\(/), ['pool-area.tsx']);
  assert.deepEqual(using(/\buseWallet\(/), ['pool-area.tsx', 'wallet-card.tsx']);
});
