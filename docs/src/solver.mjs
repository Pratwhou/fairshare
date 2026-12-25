/**
 * Pure integer-cent accounting, split calculation, and minimum-transfer debt solver.
 * Zero external dependencies; works identically in browsers and Node.js.
 */

export const CURRENCIES = {
  INR: { symbol: '₹', decimals: 2, label: 'INR (₹)' },
  USD: { symbol: '$', decimals: 2, label: 'USD ($)' },
  EUR: { symbol: '€', decimals: 2, label: 'EUR (€)' },
  GBP: { symbol: '£', decimals: 2, label: 'GBP (£)' },
  JPY: { symbol: '¥', decimals: 0, label: 'JPY (¥)' },
  CAD: { symbol: 'CA$', decimals: 2, label: 'CAD (CA$)' },
  AUD: { symbol: 'A$', decimals: 2, label: 'AUD (A$)' },
};

export function currencyDecimals(code) {
  return CURRENCIES[code]?.decimals ?? 2;
}

export function currencySymbol(code) {
  return CURRENCIES[code]?.symbol ?? `${code} `;
}

export function toCents(amount, currency = 'USD') {
  const decimals = currencyDecimals(currency);
  const factor = 10 ** decimals;
  const num = typeof amount === 'string' ? Number(amount.trim()) : Number(amount);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Invalid amount: ${amount}`);
  }
  return Math.round(num * factor);
}

export function fromCents(cents, currency = 'USD') {
  const decimals = currencyDecimals(currency);
  return cents / 10 ** decimals;
}

export function formatMoney(cents, currency = 'USD') {
  const decimals = currencyDecimals(currency);
  const sym = currencySymbol(currency);
  const neg = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const val = fromCents(abs, currency).toFixed(decimals);
  return `${neg}${sym}${val}`;
}

/**
 * Distribute `totalCents` proportionally by integer weights, giving remainder
 * cents deterministically to the earliest participants so sum === totalCents.
 */
function allocateByWeights(totalCents, participantIds, weights) {
  const sumW = weights.reduce((acc, w) => acc + w, 0);
  if (participantIds.length === 0) {
    throw new Error('Select at least one participant.');
  }
  if (sumW <= 0) {
    throw new Error('Weights must add up to more than zero.');
  }

  const shares = new Map();
  const rawFloors = [];
  let allocated = 0;

  for (let i = 0; i < participantIds.length; i++) {
    const exact = (totalCents * weights[i]) / sumW;
    const floor = Math.floor(exact);
    const frac = exact - floor;
    rawFloors.push({ id: participantIds[i], floor, frac, index: i });
    allocated += floor;
  }

  let remainder = totalCents - allocated;
  // Largest-remainder distribution, tie-breaking by participant order.
  const ranked = [...rawFloors].sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.index - b.index));
  for (let i = 0; i < remainder; i++) {
    ranked[i % ranked.length].floor += 1;
  }

  for (const row of rawFloors) {
    shares.set(row.id, row.floor);
  }
  return shares;
}

/**
 * Calculate each participant's share (in integer cents) for one expense.
 * Supported modes: 'equal' | 'exact' | 'shares' | 'percent'
 */
export function calculateExpenseShares(expense, validPeopleIds, currency = 'USD') {
  const total = Number(expense.amountCents);
  if (!Number.isInteger(total) || total <= 0) {
    throw new Error(`Expense "${expense.title}" must have a positive amount.`);
  }

  const mode = expense.splitMode || 'equal';
  const participants = (expense.participants ?? []).filter((id) => validPeopleIds.has(id));
  if (participants.length === 0) {
    throw new Error(`Expense "${expense.title}" needs at least one participant.`);
  }

  if (mode === 'equal') {
    return allocateByWeights(
      total,
      participants,
      participants.map(() => 1),
    );
  }

  if (mode === 'exact') {
    const splits = expense.splits ?? {};
    const shares = new Map();
    let sum = 0;
    for (const id of participants) {
      const val = splits[id];
      const cents = val === undefined || val === '' ? 0 : toCents(val, currency);
      shares.set(id, cents);
      sum += cents;
    }
    if (sum !== total) {
      throw new Error(
        `Exact split total (${formatMoney(sum, currency)}) must equal expense total (${formatMoney(total, currency)}).`,
      );
    }
    return shares;
  }

  if (mode === 'shares') {
    const splits = expense.splits ?? {};
    const weights = participants.map((id) => {
      const w = Number(splits[id] ?? 0);
      if (!Number.isFinite(w) || w < 0) {
        throw new Error(`Invalid share weight for ${id}.`);
      }
      return w;
    });
    return allocateByWeights(total, participants, weights);
  }

  if (mode === 'percent') {
    const splits = expense.splits ?? {};
    const percents = participants.map((id) => {
      const p = Number(splits[id] ?? 0);
      if (!Number.isFinite(p) || p < 0) {
        throw new Error(`Invalid percentage for ${id}.`);
      }
      return p;
    });
    const sumPct = percents.reduce((a, b) => a + b, 0);
    if (Math.abs(sumPct - 100) > 0.01) {
      throw new Error(`Percentages must add up to 100% (currently ${sumPct.toFixed(2)}%).`);
    }
    return allocateByWeights(total, participants, percents);
  }

  throw new Error(`Unknown split mode: ${mode}`);
}

/**
 * Compute net paid, owed, and balance (paid - owed) in integer cents per person.
 * Conservation invariant: sum of all balances is strictly 0.
 */
export function computeSummary(people, expenses, currency = 'USD') {
  const validIds = new Set(people.map((p) => p.id));
  const stats = new Map();
  for (const p of people) {
    stats.set(p.id, { id: p.id, name: p.name, paidCents: 0, owedCents: 0, balanceCents: 0 });
  }

  let totalSpendCents = 0;
  let rawIouCount = 0;

  for (const exp of expenses) {
    if (!validIds.has(exp.paidBy)) {
      throw new Error(`Expense "${exp.title}" references an unknown payer.`);
    }
    const shares = calculateExpenseShares(exp, validIds, currency);
    totalSpendCents += exp.amountCents;

    const payerStat = stats.get(exp.paidBy);
    payerStat.paidCents += exp.amountCents;

    for (const [id, share] of shares.entries()) {
      stats.get(id).owedCents += share;
      if (id !== exp.paidBy && share > 0) {
        rawIouCount += 1;
      }
    }
  }

  const balances = [];
  for (const row of stats.values()) {
    row.balanceCents = row.paidCents - row.owedCents;
    balances.push(row);
  }

  const transfers = simplifyDebts(balances);
  return { totalSpendCents, balances, transfers, rawIouCount };
}

/**
 * Greedy minimum-transfer solver pairing largest creditor with largest debtor.
 */
export function simplifyDebts(balances) {
  const creditors = [];
  const debtors = [];

  for (const b of balances) {
    if (b.balanceCents > 0) {
      creditors.push({ id: b.id, name: b.name, amount: b.balanceCents });
    } else if (b.balanceCents < 0) {
      debtors.push({ id: b.id, name: b.name, amount: -b.balanceCents });
    }
  }

  const transfers = [];
  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
    debtors.sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

    const cred = creditors[0];
    const debt = debtors[0];
    const settle = Math.min(cred.amount, debt.amount);

    if (settle > 0) {
      transfers.push({
        fromId: debt.id,
        fromName: debt.name,
        toId: cred.id,
        toName: cred.name,
        amountCents: settle,
      });
    }

    cred.amount -= settle;
    debt.amount -= settle;
    if (cred.amount === 0) creditors.shift();
    if (debt.amount === 0) debtors.shift();
  }

  return transfers;
}

export function formatShareText(tripName, currency, summary) {
  const lines = [];
  lines.push(`${tripName || 'FairShare Group'} — Settlement Summary`);
  lines.push(`Total spent: ${formatMoney(summary.totalSpendCents, currency)}`);
  lines.push('');

  if (summary.transfers.length === 0) {
    lines.push('Everyone is settled up!');
  } else {
    lines.push(
      `Minimum transfers (${summary.transfers.length}${
        summary.rawIouCount > summary.transfers.length
          ? `, down from ${summary.rawIouCount} IOUs`
          : ''
      }):`,
    );
    for (const t of summary.transfers) {
      lines.push(`• ${t.fromName} pays ${t.toName}: ${formatMoney(t.amountCents, currency)}`);
    }
  }
  lines.push('');
  lines.push('Per person:');
  for (const b of summary.balances) {
    const sign = b.balanceCents > 0 ? '+' : '';
    lines.push(
      `- ${b.name}: paid ${formatMoney(b.paidCents, currency)}, share ${formatMoney(b.owedCents, currency)}, net ${sign}${formatMoney(b.balanceCents, currency)}`,
    );
  }
  return lines.join('\n');
}

function csvCell(value) {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function toCsv(people, expenses, currency = 'USD') {
  const nameById = new Map(people.map((p) => [p.id, p.name]));
  const rows = [['Title', 'Paid By', `Amount (${currency})`, 'Split Mode', 'Participants', 'Note']];
  for (const exp of expenses) {
    const names = (exp.participants ?? []).map((id) => nameById.get(id) ?? id).join('; ');
    rows.push([
      exp.title,
      nameById.get(exp.paidBy) ?? exp.paidBy,
      fromCents(exp.amountCents, currency).toFixed(currencyDecimals(currency)),
      exp.splitMode,
      names,
      exp.note ?? '',
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}
