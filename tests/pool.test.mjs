/**
 * The app's calls to its savings pool contract (`lib/stellar/pool.ts`), against
 * the stand-in RPC service of `tests/fixtures/stellar/fake-network.mjs`.
 *
 * Held here: the pool's facts are one read-only read of exactly `pool_info`,
 * and every fact's shape is checked, each limit exactly on it and one past it;
 * a saver's place is one read of `saver_info(wallet)`; a cleared test network
 * and a contract that is not the pool are named, never thrown; a put-in is
 * `put_in(saver, amount)`, a take-out `take_out(saver, shares)` and a reward
 * `add_reward(amount)`, each with an address and an `i128` at most, prepared
 * for the wallet that signs; the contract's refusals 900 to 905 and the test
 * money's 10 come back with their number; a reward from a wallet that is not
 * the owner is `needs-another-signature` before anything is signed; a sent
 * change keeps its reference only where it is, or may be, on the network; and
 * the library's refusal numbers and the values file agree with the contract's
 * own source.
 *
 * Nothing reaches the network, and nothing is written to the console.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Address, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';

import { READ_ONLY_SOURCE } from '../lib/stellar/fundraiser.ts';
import {
  POOL_REFUSALS,
  TEST_MONEY_NOT_ENOUGH,
  addReward,
  preparePutIn,
  prepareReward,
  prepareTakeOut,
  putIn,
  readPool,
  readSaver,
  sendSignedPoolCall,
  takeOut,
  wholeShare,
} from '../lib/stellar/pool.ts';
import {
  CONTRACT_ID,
  ENDPOINTS,
  FRIEND,
  WALLET,
  captureConsole,
  diagnosticContractError,
  installFakeNetwork,
  invocationOf,
  ledgerEntriesForAccount,
  readBack,
  scAddress,
  scI128,
  sendAnswer,
  signAs,
  simulationError,
  simulationSuccess,
  sorobanData,
  sourceAccountSignatureEntry,
  transactionAnswer,
} from './fixtures/stellar/fake-network.mjs';

const OWNER = WALLET.publicKey();
const SAVER = FRIEND.publicKey();
/** A contract address made here, standing in for the test money's contract. */
const MONEY = StrKey.encodeContract(Buffer.alloc(32, 7));

const XLM = BigInt(10_000_000);
const SHARE = BigInt('10000000000000');

async function withNetwork(check) {
  const network = installFakeNetwork();
  const quiet = captureConsole();
  try {
    await check(network);
  } finally {
    quiet.restore();
    network.restore();
  }
  assert.deepEqual(quiet.seen, [], 'nothing was written to the console');
  assert.deepEqual(network.unexpected, [], 'every request went to an address the stand-in answers');
}

const xdrOf = (values) => values.map((value) => value.toXDR('base64'));

/** A contract's answer with named parts, as the network gives one: a map with its names in order. */
function scParts(parts) {
  const names = Object.keys(parts).sort();
  return xdr.ScVal.scvMap(names.map((name) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: parts[name] })));
}

/** The pool's facts after 100 test XLM went in and a reward of 10; `overrides` replaces single parts. */
function poolAnswer(overrides = {}) {
  return scParts({
    owner: scAddress(OWNER),
    money_contract: scAddress(MONEY),
    share_name: xdr.ScVal.scvString('Pool share'),
    share_symbol: xdr.ScVal.scvString('POOL'),
    share_decimals: xdr.ScVal.scvU32(13),
    one_share_worth: scI128(10_999_999),
    money: scI128(XLM * BigInt(110)),
    shares: scI128(SHARE * BigInt(100)),
    ...overrides,
  });
}

/** Answers each read-only simulation by the call it carries, and records what was asked. */
function answerReads(network, answers) {
  const asked = [];
  network.rpc('simulateTransaction', (params) => {
    const simulated = readBack(params.transaction);
    const call = invocationOf(simulated);
    asked.push({ source: simulated.source, signatures: simulated.signatures.length, ...call });
    const answer = answers[call.name];
    assert.ok(answer !== undefined, `no answer written for ${call.name}`);
    return typeof answer === 'function' ? answer(call) : simulationSuccess(answer);
  });
  return asked;
}

/* ------------------------------------------------------------------------ */
/* Reading the pool                                                         */
/* ------------------------------------------------------------------------ */

test('the pool’s facts are one read-only read of pool_info', async () => {
  await withNetwork(async (network) => {
    const asked = answerReads(network, { pool_info: poolAnswer() });
    assert.deepEqual(await readPool(CONTRACT_ID, ENDPOINTS), {
      ok: true,
      owner: OWNER,
      moneyContract: MONEY,
      shareName: 'Pool share',
      shareSymbol: 'POOL',
      shareDecimals: 13,
      oneShareWorth: BigInt(10_999_999),
      money: XLM * BigInt(110),
      shares: SHARE * BigInt(100),
    });
    assert.equal(asked.length, 1, 'one question as the page loads');
    assert.equal(network.requests.length, 1);
    const [call] = asked;
    assert.equal(call.contract, CONTRACT_ID);
    assert.equal(call.name, 'pool_info');
    assert.deepEqual(call.args, []);
    assert.equal(call.source, READ_ONLY_SOURCE, 'a read is never sent from a person’s wallet');
    assert.equal(call.signatures, 0);
  });
});

test('every fact of the pool is checked for its shape, each limit exactly on it and one past it', async () => {
  const accepted = [
    [{ share_name: xdr.ScVal.scvString('a') }, 'shareName', 'a'],
    [{ share_name: xdr.ScVal.scvString('n'.repeat(32)) }, 'shareName', 'n'.repeat(32)],
    [{ share_name: xdr.ScVal.scvString('Birikim Havuzu payı') }, 'shareName', 'Birikim Havuzu payı'],
    [{ share_symbol: xdr.ScVal.scvString('S') }, 'shareSymbol', 'S'],
    [{ share_symbol: xdr.ScVal.scvString('S'.repeat(12)) }, 'shareSymbol', 'S'.repeat(12)],
    [{ share_decimals: xdr.ScVal.scvU32(0) }, 'shareDecimals', 0],
    [{ share_decimals: xdr.ScVal.scvU32(38) }, 'shareDecimals', 38],
    [{ one_share_worth: scI128(0) }, 'oneShareWorth', BigInt(0)],
    [{ money: scI128(0) }, 'money', BigInt(0)],
    [{ shares: scI128(0) }, 'shares', BigInt(0)],
    // An owner may be a contract's address: the contract takes any address as its owner.
    [{ owner: scAddress(MONEY) }, 'owner', MONEY],
  ];
  for (const [override, part, expected] of accepted) {
    await withNetwork(async (network) => {
      answerReads(network, { pool_info: poolAnswer(override) });
      const reading = await readPool(CONTRACT_ID, ENDPOINTS);
      assert.equal(reading.ok, true, JSON.stringify(Object.keys(override)));
      assert.equal(reading[part], expected);
    });
  }
  const refused = [
    { share_name: xdr.ScVal.scvString('') },
    { share_name: xdr.ScVal.scvString('n'.repeat(33)) },
    { share_name: xdr.ScVal.scvU32(7) },
    { share_symbol: xdr.ScVal.scvString('') },
    { share_symbol: xdr.ScVal.scvString('S'.repeat(13)) },
    { share_symbol: scAddress(OWNER) },
    { share_decimals: xdr.ScVal.scvU32(39) },
    { share_decimals: scI128(13) },
    { one_share_worth: scI128(-1) },
    { one_share_worth: xdr.ScVal.scvU32(1) },
    { money: scI128(-1) },
    { money: xdr.ScVal.scvString('110') },
    { shares: scI128(-1) },
    { shares: xdr.ScVal.scvVoid() },
    { owner: xdr.ScVal.scvString('the owner') },
    { owner: xdr.ScVal.scvVoid() },
    { money_contract: scAddress(OWNER) },
    { money_contract: xdr.ScVal.scvVoid() },
  ];
  for (const override of refused) {
    await withNetwork(async (network) => {
      answerReads(network, { pool_info: poolAnswer(override) });
      assert.deepEqual(await readPool(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' }, JSON.stringify(Object.keys(override)));
    });
  }
  // An answer that is not a set of named parts at all, and one with a part missing.
  const { shares: _left_out, ...withoutShares } = {
    owner: scAddress(OWNER),
    money_contract: scAddress(MONEY),
    share_name: xdr.ScVal.scvString('Pool share'),
    share_symbol: xdr.ScVal.scvString('POOL'),
    share_decimals: xdr.ScVal.scvU32(13),
    one_share_worth: scI128(1),
    money: scI128(1),
    shares: scI128(1),
  };
  for (const answer of [scI128(1), xdr.ScVal.scvVoid(), xdr.ScVal.scvVec([scI128(1)]), scParts(withoutShares)]) {
    await withNetwork(async (network) => {
      answerReads(network, { pool_info: answer });
      assert.deepEqual(await readPool(CONTRACT_ID, ENDPOINTS), { ok: false, reason: 'unexpected-answer' });
    });
  }
});

test('a cleared test network and a contract that is not the pool are named, never thrown', async () => {
  for (const [hostError, reason] of [
    ['Error(Storage, MissingValue)', 'contract-not-found'],
    ['Error(WasmVm, MissingValue)', 'no-such-call'],
  ]) {
    await withNetwork(async (network) => {
      network.rpc('simulateTransaction', () => simulationError(hostError));
      assert.deepEqual(await readPool(CONTRACT_ID, ENDPOINTS), { ok: false, reason });
      assert.deepEqual(await readSaver(CONTRACT_ID, SAVER, ENDPOINTS), { ok: false, reason });
    });
  }
  await withNetwork(async (network) => {
    for (const notAContract of [OWNER, '', CONTRACT_ID.toLowerCase()]) {
      assert.deepEqual(await readPool(notAContract, ENDPOINTS), { ok: false, reason: 'not-a-contract-address' });
    }
    assert.equal(network.requests.length, 0, 'an address that is not a contract’s is refused before the network is asked');
  });
});

/* ------------------------------------------------------------------------ */
/* Reading one saver                                                        */
/* ------------------------------------------------------------------------ */

test('a saver’s shares and their worth are one read of saver_info for that wallet', async () => {
  await withNetwork(async (network) => {
    const asked = answerReads(network, { saver_info: scParts({ shares: scI128(SHARE * BigInt(60)), worth: scI128(659_999_999) }) });
    assert.deepEqual(await readSaver(CONTRACT_ID, SAVER, ENDPOINTS), { ok: true, shares: SHARE * BigInt(60), worth: BigInt(659_999_999) });
    assert.equal(asked.length, 1);
    assert.equal(asked[0].name, 'saver_info');
    assert.equal(asked[0].source, READ_ONLY_SOURCE);
    assert.deepEqual(xdrOf(asked[0].args), xdrOf([scAddress(SAVER)]));
  });
  for (const [answer, expected] of [
    [scParts({ shares: scI128(0), worth: scI128(0) }), { ok: true, shares: BigInt(0), worth: BigInt(0) }],
    [scParts({ shares: scI128(-1), worth: scI128(0) }), { ok: false, reason: 'unexpected-answer' }],
    [scParts({ shares: scI128(1), worth: scI128(-1) }), { ok: false, reason: 'unexpected-answer' }],
    [scParts({ shares: xdr.ScVal.scvU32(1), worth: scI128(1) }), { ok: false, reason: 'unexpected-answer' }],
    [scParts({ shares: scI128(1) }), { ok: false, reason: 'unexpected-answer' }],
    [scI128(1), { ok: false, reason: 'unexpected-answer' }],
  ]) {
    await withNetwork(async (network) => {
      answerReads(network, { saver_info: answer });
      assert.deepEqual(await readSaver(CONTRACT_ID, SAVER, ENDPOINTS), expected);
    });
  }
  await withNetwork(async (network) => {
    for (const wallet of [CONTRACT_ID, SAVER.toLowerCase(), '', `${SAVER.slice(0, -1)}A`]) {
      assert.deepEqual(await readSaver(CONTRACT_ID, wallet, ENDPOINTS), { ok: false, reason: 'invalid-address' });
    }
    assert.equal(network.requests.length, 0, 'a wallet that is not one is refused before the network is asked');
  });
});

/* ------------------------------------------------------------------------ */
/* Putting in, taking out and the reward                                    */
/* ------------------------------------------------------------------------ */

/** Answers the wallet's lookup and a successful simulation, recording what was simulated. */
function answerPrepare(network, { wallet = FRIEND, signatureEntries, simulate } = {}) {
  const simulated = [];
  network.rpc('getLedgerEntries', () => ledgerEntriesForAccount(wallet));
  network.rpc('simulateTransaction', (params) => {
    const transaction = readBack(params.transaction);
    simulated.push(transaction);
    if (simulate !== undefined) return simulate();
    const { name, args } = invocationOf(transaction);
    const entries = signatureEntries === undefined ? [sourceAccountSignatureEntry(CONTRACT_ID, name, args)] : signatureEntries(name, args);
    return simulationSuccess(xdr.ScVal.scvVoid(), { authEntries: entries });
  });
  return simulated;
}

/** The three changes, each prepared with the smallest amount, for checks that hold for all of them. */
const EVERY_CHANGE = [
  ['put-in', FRIEND, () => preparePutIn(CONTRACT_ID, SAVER, BigInt(1), ENDPOINTS)],
  ['take-out', FRIEND, () => prepareTakeOut(CONTRACT_ID, SAVER, BigInt(1), ENDPOINTS)],
  ['reward', WALLET, () => prepareReward(CONTRACT_ID, OWNER, BigInt(1), ENDPOINTS)],
];

test('a put-in is put_in(saver, amount), prepared for the saver’s wallet to sign', async () => {
  await withNetwork(async (network) => {
    const simulated = answerPrepare(network);
    const prepared = await preparePutIn(CONTRACT_ID, SAVER, XLM * BigInt(10), ENDPOINTS);
    assert.equal(prepared.ok, true, JSON.stringify(prepared));
    assert.equal(simulated[0].source, SAVER);
    const change = readBack(prepared.xdr);
    assert.equal(change.source, SAVER, 'the saver signs and pays the small fee');
    assert.equal(change.signatures.length, 0, 'nothing is signed here');
    const call = invocationOf(change);
    assert.equal(call.contract, CONTRACT_ID);
    assert.equal(call.name, 'put_in');
    assert.deepEqual(xdrOf(call.args), xdrOf([scAddress(SAVER), nativeToScVal(XLM * BigInt(10), { type: 'i128' })]));
  });
});

test('a take-out is take_out(saver, shares), prepared for the saver’s wallet to sign', async () => {
  await withNetwork(async (network) => {
    answerPrepare(network);
    // Share units run far past what an ordinary number holds exactly: they travel as a bigint.
    const shares = SHARE * BigInt(1_000_000) + BigInt(1);
    const prepared = await prepareTakeOut(CONTRACT_ID, SAVER, shares, ENDPOINTS);
    assert.equal(prepared.ok, true, JSON.stringify(prepared));
    const change = readBack(prepared.xdr);
    assert.equal(change.source, SAVER);
    const call = invocationOf(change);
    assert.equal(call.name, 'take_out');
    assert.deepEqual(xdrOf(call.args), xdrOf([scAddress(SAVER), scI128('10000000000000000001')]));
  });
});

test('a reward is add_reward(amount), prepared for the owner’s wallet to sign', async () => {
  await withNetwork(async (network) => {
    answerPrepare(network, { wallet: WALLET });
    const prepared = await prepareReward(CONTRACT_ID, OWNER, XLM * BigInt(10), ENDPOINTS);
    assert.equal(prepared.ok, true, JSON.stringify(prepared));
    const change = readBack(prepared.xdr);
    assert.equal(change.source, OWNER);
    const call = invocationOf(change);
    assert.equal(call.name, 'add_reward');
    assert.deepEqual(xdrOf(call.args), xdrOf([scI128(100_000_000)]));
  });
});

test('an amount that is not a whole number is refused before the network is asked', async () => {
  await withNetwork(async (network) => {
    for (const amount of [1.5, '1.5', null, undefined, Number.NaN]) {
      assert.deepEqual(await preparePutIn(CONTRACT_ID, SAVER, amount, ENDPOINTS), { ok: false, reason: 'invalid-value' });
      assert.deepEqual(await prepareTakeOut(CONTRACT_ID, SAVER, amount, ENDPOINTS), { ok: false, reason: 'invalid-value' });
      assert.deepEqual(await prepareReward(CONTRACT_ID, OWNER, amount, ENDPOINTS), { ok: false, reason: 'invalid-value' });
    }
    assert.equal(network.requests.length, 0);
  });
});

test('the contract’s refusals 900 to 905 and the test money’s 10 come back with their number, before anything is signed', async () => {
  const numbers = [...Object.values(POOL_REFUSALS), TEST_MONEY_NOT_ENOUGH];
  assert.deepEqual(numbers, [900, 901, 902, 903, 904, 905, 10]);
  for (const code of numbers) {
    for (const [label, wallet, prepare] of EVERY_CHANGE) {
      await withNetwork(async (network) => {
        answerPrepare(network, { wallet, simulate: () => simulationError(`Error(Contract, #${code})`) });
        assert.deepEqual(await prepare(), { ok: false, reason: 'call-refused', code }, `${label} ${code}`);
        assert.ok(!network.requests.some((request) => request.json.method === 'sendTransaction'), 'nothing was sent');
      });
    }
  }
});

test('a change on a pool whose record needs restoring is contract-archived, before anything is signed', async () => {
  const restore = { restorePreamble: { minResourceFee: '1000', transactionData: sorobanData('1000').toXDR('base64') } };
  for (const [label, wallet, prepare] of EVERY_CHANGE) {
    await withNetwork(async (network) => {
      answerPrepare(network, { wallet, simulate: () => ({ ...simulationSuccess(xdr.ScVal.scvVoid()), ...restore }) });
      assert.deepEqual(await prepare(), { ok: false, reason: 'contract-archived' }, label);
    });
  }
});

/** An entry asking `address` itself to sign `name`, as the network gives one when another wallet must sign. */
function addressSignatureEntry(address, name, args) {
  return new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({
        address: new Address(address).toScAddress(),
        nonce: new xdr.Int64(7),
        signatureExpirationLedger: 0,
        signature: xdr.ScVal.scvVoid(),
      }),
    ),
    rootInvocation: sourceAccountSignatureEntry(CONTRACT_ID, name, args).rootInvocation(),
  });
}

test('a reward from a wallet that is not the owner is needs-another-signature, and the wallet is never asked', async () => {
  // The contract asks the owner to sign every reward: from a saver's wallet, that is another wallet's signature.
  const ownerMustSign = (name, args) => [addressSignatureEntry(OWNER, name, args)];
  await withNetwork(async (network) => {
    answerPrepare(network, { signatureEntries: ownerMustSign });
    assert.deepEqual(await prepareReward(CONTRACT_ID, SAVER, XLM, ENDPOINTS), { ok: false, reason: 'needs-another-signature' });
  });
  await withNetwork(async (network) => {
    answerPrepare(network, { signatureEntries: ownerMustSign });
    const stages = [];
    const change = await addReward(CONTRACT_ID, SAVER, XLM, (stage) => stages.push(stage), ENDPOINTS);
    assert.deepEqual(change, { ok: false, reason: 'needs-another-signature', hash: null });
    assert.deepEqual(stages, ['preparing'], 'the wallet was never asked to approve');
    assert.deepEqual(network.requests.map((request) => request.json.method), ['getLedgerEntries', 'simulateTransaction']);
  });
});

test('a prepared change waits for the wallet, and without one nothing is sent', async () => {
  // These checks run in Node, where no Varial can be: the wallet step answers that, and nothing goes out.
  for (const [label, wallet, change] of [
    ['put-in', FRIEND, (onStage) => putIn(CONTRACT_ID, SAVER, XLM, onStage, ENDPOINTS)],
    ['take-out', FRIEND, (onStage) => takeOut(CONTRACT_ID, SAVER, SHARE, onStage, ENDPOINTS)],
    ['reward', WALLET, (onStage) => addReward(CONTRACT_ID, OWNER, XLM, onStage, ENDPOINTS)],
  ]) {
    await withNetwork(async (network) => {
      answerPrepare(network, { wallet });
      const stages = [];
      assert.deepEqual(await change((stage) => stages.push(stage)), { ok: false, reason: 'wallet-missing', hash: null }, label);
      assert.deepEqual(stages, ['preparing', 'approving'], label);
      assert.ok(!network.requests.some((request) => request.json.method === 'sendTransaction'), `${label}: nothing was sent`);
    });
  }
});

/** A put-in prepared against the stand-in and signed by the saver's wallet, for the test network. */
async function signedPutIn() {
  const setup = installFakeNetwork();
  try {
    answerPrepare(setup);
    const prepared = await preparePutIn(CONTRACT_ID, SAVER, XLM, ENDPOINTS);
    assert.equal(prepared.ok, true);
    return { signedXdr: signAs(FRIEND, prepared.xdr), hash: readBack(prepared.xdr).hash().toString('hex') };
  } finally {
    setup.restore();
  }
}

test('a signed change is sent once and confirmed, and keeps its reference only where it is or may be on the network', async () => {
  const { signedXdr, hash } = await signedPutIn();
  await withNetwork(async (network) => {
    network.rpc('sendTransaction', (params) => {
      assert.equal(params.transaction, signedXdr);
      return sendAnswer('PENDING', hash);
    });
    const answers = ['NOT_FOUND', 'SUCCESS'];
    network.rpc('getTransaction', () => transactionAnswer(answers.shift(), hash));
    assert.deepEqual(await sendSignedPoolCall(signedXdr, ENDPOINTS), { ok: true, hash });
    assert.equal(network.requests.filter((request) => request.json.method === 'sendTransaction').length, 1);
  });
  await withNetwork(async (network) => {
    // Refused on the network with the contract's number: on the explorer too.
    network.rpc('sendTransaction', () => sendAnswer('PENDING', hash));
    network.rpc('getTransaction', () =>
      transactionAnswer('FAILED', hash, { diagnosticEventsXdr: [diagnosticContractError(902).toXDR('base64')] }),
    );
    assert.deepEqual(await sendSignedPoolCall(signedXdr, ENDPOINTS), { ok: false, reason: 'call-refused', code: 902, hash });
  });
  await withNetwork(async (network) => {
    // Never confirmed within the wait: it may still go through, so it keeps its reference.
    network.rpc('sendTransaction', () => sendAnswer('PENDING', hash));
    network.rpc('getTransaction', () => transactionAnswer('NOT_FOUND', hash));
    assert.deepEqual(await sendSignedPoolCall(signedXdr, ENDPOINTS), { ok: false, reason: 'still-pending', hash });
  });
  await withNetwork(async (network) => {
    // The network did not take it: nothing to see on the explorer.
    network.rpc('sendTransaction', () => sendAnswer('TRY_AGAIN_LATER', hash));
    assert.deepEqual(await sendSignedPoolCall(signedXdr, ENDPOINTS), { ok: false, reason: 'busy', hash: null });
  });
  await withNetwork(async (network) => {
    assert.deepEqual(await sendSignedPoolCall('', ENDPOINTS), { ok: false, reason: 'not-a-transaction', hash: null });
    assert.equal(network.requests.length, 0);
  });
});

/* ------------------------------------------------------------------------ */
/* The library, the values file and the contract agree                      */
/* ------------------------------------------------------------------------ */

const CONTRACT_SOURCE = readFileSync(new URL('../contracts/pool/src/lib.rs', import.meta.url), 'utf8');

test('one whole share is 10 to the power of the share’s decimals, as a bigint', () => {
  assert.equal(wholeShare(0), BigInt(1));
  assert.equal(wholeShare(7), XLM);
  assert.equal(wholeShare(13), SHARE);
  assert.equal(wholeShare(38), BigInt(`1${'0'.repeat(38)}`));
});

test('the library’s refusal numbers are the contract’s own, name by name', () => {
  const inContract = [...CONTRACT_SOURCE.matchAll(/^ {4}([A-Z][A-Za-z]+) = (9\d\d),$/gm)].map(([, name, number]) => [name, Number(number)]);
  const inLibrary = Object.entries(POOL_REFUSALS).map(([name, number]) => [`${name[0].toUpperCase()}${name.slice(1)}`, number]);
  // The last two are refusals of a publish: no page can meet them.
  assert.deepEqual(inContract, [...inLibrary, ['ShareNameLength', 906], ['ShareSymbolLength', 907]]);
});

test('the values file names each value the contract is published with, and nothing else', () => {
  const inputs = /pub fn __constructor\(e: &Env, ([^)]*)\)/.exec(CONTRACT_SOURCE);
  assert.ok(inputs !== null, 'the contract has a constructor');
  const names = inputs[1].split(',').map((input) => input.split(':')[0].trim());
  assert.deepEqual(names, ['owner', 'money_contract', 'share_name', 'share_symbol']);
  const values = JSON.parse(readFileSync(new URL('../stellar/contracts/pool.values.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(values), names);
  // A person fills in or changes each value on Tellop's Stellar page, so only their kind is held here.
  for (const name of names) assert.equal(typeof values[name], 'string', name);
});
