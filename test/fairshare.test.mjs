import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeStateFromHash, encodeStateToHash } from '../docs/src/codec.mjs';
import {
  calculateExpenseShares,
  computeSummary,
  formatMoney,
  formatShareText,
  simplifyDebts,
  toCents,
  toCsv,
} from '../docs/src/solver.mjs';

const PEOPLE = [
  { id: 'a', name: 'Aarav' },
  { id: 'b', name: 'Priya' },
  { id: 'c', name: 'Rohan' },
  { id: 'd', name: 'Meera' },
];
const IDS = new Set(PEOPLE.map((p) => p.id));

describe('toCents & formatMoney', () => {
  it('converts decimal amounts and formats currencies safely', () => {
    assert.equal(toCents('12.34', 'USD'), 1234);
    assert.equal(toCents(100, 'INR'), 10000);
    assert.equal(toCents('1500', 'JPY'), 1500);
    assert.equal(formatMoney(1234, 'USD'), '$12.34');
    assert.equal(formatMoney(-500, 'INR'), '-₹5.00');
    assert.equal(formatMoney(1500, 'JPY'), '¥1500');
  });

  it('rejects negative or invalid numbers', () => {
    assert.throws(() => toCents('-5', 'USD'));
    assert.throws(() => toCents('abc', 'USD'));
  });
});

describe('calculateExpenseShares', () => {
  it('splits $10.00 equally across 3 friends with exact cent conservation', () => {
    const shares = calculateExpenseShares(
      { title: 'Pizza', amountCents: 1000, paidBy: 'a', splitMode: 'equal', participants: ['a', 'b', 'c'] },
      IDS,
      'USD',
    );
    assert.equal(shares.get('a'), 334);
    assert.equal(shares.get('b'), 333);
    assert.equal(shares.get('c'), 333);
    assert.equal(shares.get('a') + shares.get('b') + shares.get('c'), 1000);
  });

  it('supports exact split mode and validates total matches', () => {
    const ok = calculateExpenseShares(
      {
        title: 'Dinner',
        amountCents: 2500,
        paidBy: 'a',
        splitMode: 'exact',
        participants: ['a', 'b'],
        splits: { a: '10.00', b: '15.00' },
      },
      IDS,
      'USD',
    );
    assert.equal(ok.get('a'), 1000);
    assert.equal(ok.get('b'), 1500);

    assert.throws(() =>
      calculateExpenseShares(
        {
          title: 'Dinner',
          amountCents: 2500,
          paidBy: 'a',
          splitMode: 'exact',
          participants: ['a', 'b'],
          splits: { a: '10.00', b: '10.00' },
        },
        IDS,
        'USD',
      ),
    );
  });

  it('supports weighted shares split mode', () => {
    const shares = calculateExpenseShares(
      {
        title: 'Cab',
        amountCents: 4000,
        paidBy: 'a',
        splitMode: 'shares',
        participants: ['a', 'b', 'c'],
        splits: { a: 1, b: 1, c: 2 },
      },
      IDS,
      'USD',
    );
    assert.equal(shares.get('a'), 1000);
    assert.equal(shares.get('b'), 1000);
    assert.equal(shares.get('c'), 2000);
  });

  it('supports percent split mode and validates 100% sum', () => {
    const shares = calculateExpenseShares(
      {
        title: 'Rent',
        amountCents: 10000,
        paidBy: 'a',
        splitMode: 'percent',
        participants: ['a', 'b'],
        splits: { a: 60, b: 40 },
      },
      IDS,
      'USD',
    );
    assert.equal(shares.get('a'), 6000);
    assert.equal(shares.get('b'), 4000);

    assert.throws(() =>
      calculateExpenseShares(
        {
          title: 'Rent',
          amountCents: 10000,
          paidBy: 'a',
          splitMode: 'percent',
          participants: ['a', 'b'],
          splits: { a: 50, b: 40 },
        },
        IDS,
        'USD',
      ),
    );
  });
});

describe('computeSummary & simplifyDebts', () => {
  it('maintains zero-sum balance invariant and minimizes transfers', () => {
    const expenses = [
      { id: '1', title: 'Hotel', amountCents: 12000, paidBy: 'a', splitMode: 'equal', participants: ['a', 'b', 'c', 'd'] },
      { id: '2', title: 'Food', amountCents: 4000, paidBy: 'b', splitMode: 'equal', participants: ['a', 'b', 'c', 'd'] },
      { id: '3', title: 'Fuel', amountCents: 2000, paidBy: 'c', splitMode: 'equal', participants: ['a', 'b', 'c', 'd'] },
    ];
    const summary = computeSummary(PEOPLE, expenses, 'USD');
    const netSum = summary.balances.reduce((acc, b) => acc + b.balanceCents, 0);
    assert.equal(netSum, 0);
    assert.equal(summary.totalSpendCents, 18000);
    assert.ok(summary.transfers.length < summary.rawIouCount);
    assert.ok(summary.transfers.length <= PEOPLE.length - 1);

    // Apply transfers and assert everyone ends at balance 0
    const bal = new Map(summary.balances.map((b) => [b.id, b.balanceCents]));
    for (const t of summary.transfers) {
      bal.set(t.fromId, bal.get(t.fromId) + t.amountCents);
      bal.set(t.toId, bal.get(t.toId) - t.amountCents);
    }
    for (const v of bal.values()) {
      assert.equal(v, 0);
    }
  });

  it('returns empty transfers when already settled', () => {
    const transfers = simplifyDebts([
      { id: 'a', name: 'A', balanceCents: 0 },
      { id: 'b', name: 'B', balanceCents: 0 },
    ]);
    assert.deepEqual(transfers, []);
  });
});

describe('formatShareText, toCsv & URL hash codec', () => {
  it('formats chat summary and escapes CSV cells properly', () => {
    const expenses = [
      { id: '1', title: 'Pizza, "Large"', amountCents: 3000, paidBy: 'a', splitMode: 'equal', participants: ['a', 'b', 'c'], note: 'Line1' },
    ];
    const summary = computeSummary(PEOPLE.slice(0, 3), expenses, 'INR');
    const text = formatShareText('Dinner Night', 'INR', summary);
    assert.match(text, /Dinner Night/);
    assert.match(text, /Priya pays Aarav: ₹10\.00/);

    const csv = toCsv(PEOPLE.slice(0, 3), expenses, 'INR');
    assert.ok(csv.includes('"Pizza, ""Large"""'));
    assert.ok(csv.includes('Aarav; Priya; Rohan'));
  });

  it('round-trips UTF-8 and emoji trip state through URL hash safely', () => {
    const state = {
      tripName: 'Goa Trip 🌴 — Café & Beach',
      currency: 'INR',
      people: PEOPLE,
      expenses: [{ id: '1', title: 'Café', amountCents: 45050, paidBy: 'a', splitMode: 'equal', participants: ['a', 'b'] }],
    };
    const hash = encodeStateToHash(state);
    assert.ok(hash.startsWith('#s='));
    assert.deepEqual(decodeStateFromHash(hash), state);
    assert.equal(decodeStateFromHash('#s=%%%bad%%%'), null);
    assert.equal(decodeStateFromHash(''), null);
  });
});
