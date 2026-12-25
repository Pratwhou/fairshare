import { decodeStateFromHash, encodeStateToHash } from './src/codec.mjs';
import {
  CURRENCIES,
  calculateExpenseShares,
  computeSummary,
  currencyDecimals,
  formatMoney,
  formatShareText,
  toCents,
  toCsv,
} from './src/solver.mjs';

const STORAGE_KEY = 'fairshare_state_v1';

const DEMO_STATE = {
  tripName: 'Weekend Beach Trip',
  currency: 'INR',
  people: [
    { id: 'p1', name: 'Aarav' },
    { id: 'p2', name: 'Priya' },
    { id: 'p3', name: 'Rohan' },
    { id: 'p4', name: 'Meera' },
  ],
  expenses: [
    {
      id: 'e1',
      title: 'Beach Villa (2 nights)',
      amountCents: 1200000,
      paidBy: 'p1',
      splitMode: 'equal',
      participants: ['p1', 'p2', 'p3', 'p4'],
      splits: {},
      note: 'Booking confirmed',
    },
    {
      id: 'e2',
      title: 'Seafood Dinner',
      amountCents: 320000,
      paidBy: 'p2',
      splitMode: 'equal',
      participants: ['p1', 'p2', 'p3', 'p4'],
      splits: {},
      note: '',
    },
    {
      id: 'e3',
      title: 'Airport Cab & Fuel',
      amountCents: 180000,
      paidBy: 'p3',
      splitMode: 'shares',
      participants: ['p1', 'p2', 'p3'],
      splits: { p1: 1, p2: 1, p3: 2 },
      note: 'Meera met us directly',
    },
    {
      id: 'e4',
      title: 'Breakfast & Coffee',
      amountCents: 96000,
      paidBy: 'p4',
      splitMode: 'equal',
      participants: ['p1', 'p2', 'p3', 'p4'],
      splits: {},
      note: '',
    },
  ],
};

function makeEmptyState() {
  return { tripName: '', currency: 'INR', people: [], expenses: [] };
}

function loadInitialState() {
  const fromHash = decodeStateFromHash(window.location.hash);
  if (fromHash) return fromHash;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.people) && Array.isArray(parsed.expenses)) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes.
  }
  return structuredClone(DEMO_STATE);
}

let state = loadInitialState();

const elTripName = document.getElementById('trip-name');
const elCurrency = document.getElementById('currency-select');
const elPersonForm = document.getElementById('add-person-form');
const elPersonName = document.getElementById('person-name');
const elPeopleList = document.getElementById('people-list');
const elExpenseForm = document.getElementById('add-expense-form');
const elExpTitle = document.getElementById('exp-title');
const elExpAmount = document.getElementById('exp-amount');
const elExpPayer = document.getElementById('exp-payer');
const elExpNote = document.getElementById('exp-note');
const elParticipants = document.getElementById('participants-container');
const elFormError = document.getElementById('form-error');
const elKpiTotal = document.getElementById('kpi-total');
const elKpiTransfers = document.getElementById('kpi-transfers');
const elTransferBadge = document.getElementById('transfer-badge');
const elTransfersList = document.getElementById('transfers-list');
const elSummaryBody = document.getElementById('summary-tbody');
const elExpenseList = document.getElementById('expense-list');
const elExpenseCount = document.getElementById('expense-count');
const elLiveStatus = document.getElementById('live-status');
const elToast = document.getElementById('toast');
const elResetDialog = document.getElementById('reset-dialog');

let toastTimer = null;

function announce(msg) {
  elLiveStatus.textContent = msg;
  elToast.textContent = msg;
  elToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elToast.hidden = true;
  }, 2400);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function getSplitMode() {
  const checked = document.querySelector('input[name="split-mode"]:checked');
  return checked ? checked.value : 'equal';
}

function initCurrencyOptions() {
  elCurrency.replaceChildren();
  for (const [code, meta] of Object.entries(CURRENCIES)) {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = meta.label;
    elCurrency.appendChild(opt);
  }
}

function renderPeople() {
  elPeopleList.replaceChildren();
  if (state.people.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent = 'Add at least two friends to start splitting bills.';
    elPeopleList.appendChild(empty);
  } else {
    for (const p of state.people) {
      const li = document.createElement('li');
      li.className = 'chip';
      const nameSpan = document.createElement('span');
      nameSpan.textContent = p.name;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'chip-remove';
      removeBtn.setAttribute('aria-label', `Remove ${p.name}`);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => removePerson(p.id));
      li.append(nameSpan, removeBtn);
      elPeopleList.appendChild(li);
    }
  }

  // Update payer select
  const prevPayer = elExpPayer.value;
  elExpPayer.replaceChildren();
  for (const p of state.people) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    elExpPayer.appendChild(opt);
  }
  if (state.people.some((p) => p.id === prevPayer)) {
    elExpPayer.value = prevPayer;
  }

  renderParticipantInputs();
}

function renderParticipantInputs() {
  const mode = getSplitMode();
  elParticipants.replaceChildren();

  if (state.people.length === 0) {
    const msg = document.createElement('p');
    msg.className = 'subtle';
    msg.textContent = 'Add people above to pick participants.';
    elParticipants.appendChild(msg);
    return;
  }

  for (const p of state.people) {
    const row = document.createElement('div');
    row.className = 'participant-row';

    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'native-check';
    cb.dataset.personId = p.id;
    cb.checked = true;
    cb.id = `part-check-${p.id}`;

    const text = document.createElement('span');
    text.textContent = p.name;
    label.htmlFor = cb.id;
    label.append(cb, text);
    row.appendChild(label);

    if (mode !== 'equal') {
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.className = 'participant-split-input';
      inp.dataset.splitFor = p.id;
      inp.min = '0';
      inp.step = mode === 'exact' ? (currencyDecimals(state.currency) === 0 ? '1' : '0.01') : mode === 'shares' ? '0.5' : '0.1';
      inp.placeholder = mode === 'shares' ? '1' : mode === 'percent' ? '%' : '0';
      inp.value = mode === 'shares' ? '1' : '';
      inp.setAttribute('aria-label', `${mode} for ${p.name}`);
      row.appendChild(inp);
    }

    elParticipants.appendChild(row);
  }
}

function renderSummaryAndHistory() {
  const decimals = currencyDecimals(state.currency);
  elExpAmount.step = decimals === 0 ? '1' : '0.01';
  elTripName.value = state.tripName;
  elCurrency.value = state.currency;

  const summary = computeSummary(state.people, state.expenses, state.currency);
  elKpiTotal.textContent = formatMoney(summary.totalSpendCents, state.currency);
  elKpiTransfers.textContent = String(summary.transfers.length);

  if (summary.transfers.length === 0) {
    elTransferBadge.textContent = 'No payments needed right now.';
  } else if (summary.rawIouCount > summary.transfers.length) {
    elTransferBadge.textContent = `Simplified from ${summary.rawIouCount} raw IOUs to ${summary.transfers.length} transfer(s).`;
  } else {
    elTransferBadge.textContent = `${summary.transfers.length} transfer(s) settle everyone.`;
  }

  elTransfersList.replaceChildren();
  if (summary.transfers.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = state.expenses.length === 0 ? 'Add an expense to see who owes whom.' : 'Everyone is settled up!';
    elTransfersList.appendChild(li);
  } else {
    for (const t of summary.transfers) {
      const li = document.createElement('li');
      li.className = 'transfer-item';
      const desc = document.createElement('span');
      const fromStrong = document.createElement('strong');
      fromStrong.textContent = t.fromName;
      const mid = document.createTextNode(' pays ');
      const toStrong = document.createElement('strong');
      toStrong.textContent = t.toName;
      desc.append(fromStrong, mid, toStrong);
      const amt = document.createElement('span');
      amt.className = 'transfer-amt';
      amt.textContent = formatMoney(t.amountCents, state.currency);
      li.append(desc, amt);
      elTransfersList.appendChild(li);
    }
  }

  elSummaryBody.replaceChildren();
  for (const b of summary.balances) {
    const tr = document.createElement('tr');
    const tdName = document.createElement('td');
    tdName.textContent = b.name;
    const tdPaid = document.createElement('td');
    tdPaid.className = 'num';
    tdPaid.textContent = formatMoney(b.paidCents, state.currency);
    const tdOwed = document.createElement('td');
    tdOwed.className = 'num';
    tdOwed.textContent = formatMoney(b.owedCents, state.currency);
    const tdNet = document.createElement('td');
    tdNet.className = `num ${b.balanceCents > 0 ? 'pos' : b.balanceCents < 0 ? 'neg' : ''}`;
    tdNet.textContent = `${b.balanceCents > 0 ? '+' : ''}${formatMoney(b.balanceCents, state.currency)}`;
    tr.append(tdName, tdPaid, tdOwed, tdNet);
    elSummaryBody.appendChild(tr);
  }

  const nameById = new Map(state.people.map((p) => [p.id, p.name]));
  elExpenseCount.textContent = String(state.expenses.length);
  elExpenseList.replaceChildren();
  if (state.expenses.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = 'No expenses recorded yet.';
    elExpenseList.appendChild(li);
  } else {
    for (const exp of state.expenses) {
      const li = document.createElement('li');
      li.className = 'expense-item';
      const left = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = exp.title;
      const meta = document.createElement('div');
      meta.className = 'exp-meta';
      const payerName = nameById.get(exp.paidBy) ?? 'Unknown';
      const partNames = (exp.participants ?? []).map((id) => nameById.get(id) ?? id).join(', ');
      meta.textContent = `Paid by ${payerName} · ${exp.splitMode} split (${partNames})${exp.note ? ` · ${exp.note}` : ''}`;
      left.append(title, meta);

      const right = document.createElement('div');
      right.className = 'exp-right';
      const amt = document.createElement('span');
      amt.className = 'exp-amount';
      amt.textContent = formatMoney(exp.amountCents, state.currency);
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-ghost btn-sm';
      del.setAttribute('aria-label', `Delete ${exp.title}`);
      del.textContent = 'Delete';
      del.addEventListener('click', () => {
        state.expenses = state.expenses.filter((e) => e.id !== exp.id);
        saveState();
        renderSummaryAndHistory();
        announce(`Deleted ${exp.title}`);
      });
      right.append(amt, del);
      li.append(left, right);
      elExpenseList.appendChild(li);
    }
  }
}

function removePerson(personId) {
  const person = state.people.find((p) => p.id === personId);
  if (!person) return;
  const used = state.expenses.some((e) => e.paidBy === personId || e.participants.includes(personId));
  if (used) {
    announce(`Delete expenses involving ${person.name} first.`);
    return;
  }
  state.people = state.people.filter((p) => p.id !== personId);
  saveState();
  renderPeople();
  renderSummaryAndHistory();
  announce(`Removed ${person.name}`);
}

function showError(msg) {
  elFormError.textContent = msg;
  elFormError.hidden = false;
}

function clearError() {
  elFormError.hidden = true;
  elFormError.textContent = '';
}

async function copyText(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    announce(successMsg);
  } catch {
    announce('Clipboard blocked — copy manually from address bar or browser prompt.');
  }
}

// Event bindings
initCurrencyOptions();
renderPeople();
renderSummaryAndHistory();

elTripName.addEventListener('input', () => {
  state.tripName = elTripName.value;
  saveState();
});

elCurrency.addEventListener('change', () => {
  state.currency = elCurrency.value;
  saveState();
  renderParticipantInputs();
  renderSummaryAndHistory();
});

elPersonForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = elPersonName.value.trim();
  if (!name) return;
  const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  state.people.push({ id, name });
  elPersonName.value = '';
  saveState();
  renderPeople();
  renderSummaryAndHistory();
  announce(`Added ${name}`);
});

document.querySelectorAll('input[name="split-mode"]').forEach((radio) => {
  radio.addEventListener('change', () => {
    clearError();
    renderParticipantInputs();
  });
});

elExpenseForm.addEventListener('submit', (e) => {
  e.preventDefault();
  clearError();

  if (state.people.length === 0) {
    showError('Add at least one person to the group first.');
    return;
  }
  const title = elExpTitle.value.trim();
  if (!title) {
    showError('Enter what this expense was for.');
    return;
  }

  let amountCents;
  try {
    amountCents = toCents(elExpAmount.value, state.currency);
    if (amountCents <= 0) throw new Error('Amount must be greater than zero.');
  } catch {
    showError('Enter a valid positive amount.');
    return;
  }

  const paidBy = elExpPayer.value;
  const splitMode = getSplitMode();
  const checks = [...elParticipants.querySelectorAll('input[type="checkbox"]:checked')];
  const participants = checks.map((c) => c.dataset.personId);
  if (participants.length === 0) {
    showError('Select at least one participant.');
    return;
  }

  const splits = {};
  if (splitMode !== 'equal') {
    for (const id of participants) {
      const inp = elParticipants.querySelector(`input[data-split-for="${id}"]`);
      splits[id] = inp ? inp.value : '';
    }
  }

  const expense = {
    id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    title,
    amountCents,
    paidBy,
    splitMode,
    participants,
    splits,
    note: elExpNote.value.trim(),
  };

  try {
    // Validate share math before saving
    calculateExpenseShares(expense, new Set(state.people.map((p) => p.id)), state.currency);
  } catch (err) {
    showError(err.message);
    return;
  }

  state.expenses.unshift(expense);
  saveState();
  elExpTitle.value = '';
  elExpAmount.value = '';
  elExpNote.value = '';
  renderParticipantInputs();
  renderSummaryAndHistory();
  announce(`Added ${title}`);
});

document.getElementById('btn-demo').addEventListener('click', () => {
  state = structuredClone(DEMO_STATE);
  saveState();
  renderPeople();
  renderSummaryAndHistory();
  announce('Loaded Weekend Beach Trip demo');
});

document.getElementById('btn-share-link').addEventListener('click', () => {
  const hash = encodeStateToHash(state);
  const url = `${window.location.origin}${window.location.pathname}${hash}`;
  window.history.replaceState(null, '', hash);
  copyText(url, 'Shareable link copied to clipboard!');
});

document.getElementById('btn-copy-text').addEventListener('click', () => {
  const summary = computeSummary(state.people, state.expenses, state.currency);
  copyText(formatShareText(state.tripName, state.currency, summary), 'Chat summary copied!');
});

document.getElementById('btn-export-csv').addEventListener('click', () => {
  const csv = toCsv(state.people, state.expenses, state.currency);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  const safeName = (state.tripName || 'fairshare').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  link.download = `${safeName}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
  announce('Exported CSV file');
});

document.getElementById('btn-open-reset').addEventListener('click', () => {
  elResetDialog.showModal();
});

document.getElementById('btn-cancel-reset').addEventListener('click', () => {
  elResetDialog.close();
});

document.getElementById('btn-confirm-reset').addEventListener('click', () => {
  state = makeEmptyState();
  saveState();
  window.history.replaceState(null, '', window.location.pathname);
  renderPeople();
  renderSummaryAndHistory();
  elResetDialog.close();
  announce('Cleared group');
});
