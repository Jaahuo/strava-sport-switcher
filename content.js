// Strava Sport Switcher — content script for https://www.strava.com/athlete/training
//
// Save path: drives Strava's own per-row quick-edit form (open editor, set
// sport, click Save), so Strava's JS handles the request, CSRF, spinner, row
// re-render, and error display.
//
// All Strava-markup assumptions live in this block. When Strava changes its
// markup, fix it here (and update tests/content.test.js fixture).
const ROW_SELECTOR = 'tr.training-activity-row';
const SPORT_CELL_SELECTOR = 'td.view-col.col-type';
const SPORT_SELECT_SELECTOR = 'td.edit-col select[name="sport_type"]';
const QUICK_EDIT_SELECTOR = 'button.quick-edit';
const SAVE_BUTTON_SELECTOR = 'td.edit-col button[type="submit"]';
const BUSY_CELL_SELECTOR = 'td.edit-col, td.updating-col';
const ERROR_MESSAGE_SELECTOR = 'td.edit-col .message.error';
const TABLE_SELECTOR = 'table#search-results';
const RESULTS_SUMMARY_SELECTOR = '.results-summary';

// Sport options from the row's (hidden) quick-edit form.
function getSportOptions(row) {
  const select = row.querySelector(SPORT_SELECT_SELECTOR);
  if (!select) return null;
  return Array.from(select.options).map((o) => ({
    value: o.value,
    label: o.textContent.trim(),
  }));
}

// Current sport value, resolved by matching the Sport cell's display label
// against the option labels (the cell shows the label, not the value).
function getCurrentSport(row, options) {
  const cell = row.querySelector(SPORT_CELL_SELECTOR);
  const label = cell ? cell.textContent.trim() : '';
  const match = options.find((o) => o.label === label);
  return match ? match.value : null;
}

// Quick-edit editor open or save in flight? Strava toggles these cells'
// inline display styles.
function isRowBusy(row) {
  return Array.from(row.querySelectorAll(BUSY_CELL_SELECTOR)).some(
    (cell) => cell.style.display !== 'none'
  );
}

// Strava's quick-edit error message visible in the row?
function hasRowError(row) {
  const err = row.querySelector(ERROR_MESSAGE_SELECTOR);
  return !!err && err.style.display !== 'none' && err.textContent.trim() !== '';
}

// Current sport value of a row, whether or not the cell has been converted
// to a picker (after conversion the cell text is gone — read the picker).
function getRowSport(row) {
  const picker = row.querySelector(`${SPORT_CELL_SELECTOR} select.sss-picker`);
  if (picker) return picker.value;
  const options = getSportOptions(row);
  return options ? getCurrentSport(row, options) : null;
}

let applying = false;

function injectCheckbox(row) {
  if (row.querySelector('td.sss-select-col')) return;
  const td = document.createElement('td');
  td.className = 'sss-select-col';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'sss-select';
  td.append(checkbox);
  row.prepend(td);
}

function injectHeader(table) {
  const headRow = table.querySelector('thead tr');
  if (!headRow || headRow.querySelector('th.sss-select-col')) return;
  const th = document.createElement('th');
  th.className = 'sss-select-col';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'sss-select-all';
  checkbox.title = 'Select all on this page';
  checkbox.addEventListener('change', () => {
    for (const box of document.querySelectorAll(`${ROW_SELECTOR} input.sss-select`)) {
      box.checked = checkbox.checked;
    }
    updateBulkBar();
  });
  th.append(checkbox);
  headRow.prepend(th);
}

function getSelectedRows() {
  return Array.from(
    document.querySelectorAll(`${ROW_SELECTOR} input.sss-select:checked`)
  ).map((box) => box.closest('tr'));
}

function ensureBulkBar() {
  if (document.querySelector('.sss-bulk-bar')) return;
  const summary = document.querySelector(RESULTS_SUMMARY_SELECTOR);
  const firstRow = document.querySelector(ROW_SELECTOR);
  if (!summary || !firstRow) return;
  const options = getSportOptions(firstRow);
  if (!options || options.length === 0) return;

  const bar = document.createElement('div');
  bar.className = 'sss-bulk-bar';

  const label = document.createElement('span');
  label.textContent = 'Set sport:';

  const select = document.createElement('select');
  select.className = 'sss-bulk-sport';
  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    select.append(option);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sss-bulk-apply btn btn-sm btn-default';
  button.textContent = 'Apply to 0 selected';
  button.disabled = true;
  button.addEventListener('click', () => applyBulk(select.value));

  const status = document.createElement('span');
  status.className = 'sss-bulk-status';

  bar.append(label, select, button, status);
  summary.insertAdjacentElement('afterend', bar);
}

function updateBulkBar() {
  const bar = document.querySelector('.sss-bulk-bar');
  if (!bar) return;
  const count = getSelectedRows().length;
  const button = bar.querySelector('button.sss-bulk-apply');
  button.textContent = `Apply to ${count} selected`;
  button.disabled = count === 0 || applying;
}

function applySport(row, value) {
  const quickEdit = row.querySelector(QUICK_EDIT_SELECTOR);
  const sportSelect = row.querySelector(SPORT_SELECT_SELECTOR);
  const saveButton = row.querySelector(SAVE_BUTTON_SELECTOR);
  if (!quickEdit || !sportSelect || !saveButton) {
    console.error('SSS: quick-edit controls not found in row', row);
    return;
  }
  // Open Strava's editor first so its JS initializes the form fields from the
  // activity model, then override the sport and save on the next frame.
  quickEdit.click();
  requestAnimationFrame(() => {
    sportSelect.value = value;
    sportSelect.dispatchEvent(new Event('change', { bubbles: true }));
    saveButton.click();
  });
}

// Replace the Sport cell's text with a permanently visible dropdown.
function convertCell(cell, row) {
  if (cell.querySelector('select.sss-picker')) return;
  const options = getSportOptions(row);
  if (!options || options.length === 0) return;
  const current = getCurrentSport(row, options);

  const select = document.createElement('select');
  select.className = 'sss-picker';
  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    if (opt.value === current) option.selected = true;
    select.append(option);
  }
  select.addEventListener('change', () => {
    if (select.value !== current) applySport(row, select.value);
  });

  cell.replaceChildren(select);
}

const ROW_TIMEOUT_MS = 15000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Resolve when the row's save settles: editor/spinner gone (ok), Strava
// error visible (failed), or timeout. A row detached by a full re-render
// counts as saved.
async function waitForSave(row, timeoutMs) {
  const start = Date.now();
  while (!isRowBusy(row)) {
    if (!row.isConnected) return { ok: true };
    if (Date.now() - start > 2000) return { ok: true }; // save never started visibly
    await sleep(50);
  }
  for (;;) {
    if (!row.isConnected) return { ok: true };
    if (hasRowError(row)) return { ok: false, reason: 'quick-edit error' };
    if (!isRowBusy(row)) return { ok: true };
    if (Date.now() - start > timeoutMs) return { ok: false, reason: 'timeout' };
    await sleep(250);
  }
}

// Strictly sequential: ActivityListView is initialized with editAll: false
// (one editor at a time), and one-at-a-time is the rate limit — the next
// save starts only after the previous one settles.
async function applyBulk(value) {
  if (applying) return;
  const bar = document.querySelector('.sss-bulk-bar');
  const status = bar.querySelector('.sss-bulk-status');
  const rows = getSelectedRows();
  if (rows.length === 0) return;

  applying = true;
  updateBulkBar();
  let changed = 0;
  let failed = 0;
  let skipped = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    status.textContent = `Applying ${i + 1}/${rows.length}…`;
    if (getRowSport(row) === value) {
      skipped += 1;
      const box = row.querySelector('input.sss-select');
      if (box) box.checked = false;
      continue;
    }
    applySport(row, value);
    const result = await waitForSave(row, ROW_TIMEOUT_MS);
    if (result.ok) {
      changed += 1; // successful save re-renders the row, clearing its checkbox
    } else {
      failed += 1; // failed row keeps its checkbox for retry
      console.error(`SSS: bulk apply failed (${result.reason})`, row);
    }
  }

  status.textContent =
    `Done: ${changed} changed, ${failed} failed` + (skipped ? `, ${skipped} skipped` : '');
  applying = false;
  updateBulkBar();
}

function enhanceAll() {
  for (const row of document.querySelectorAll(ROW_SELECTOR)) {
    injectCheckbox(row);
    const cell = row.querySelector(SPORT_CELL_SELECTOR);
    if (cell) convertCell(cell, row);
  }
  const table = document.querySelector(TABLE_SELECTOR);
  if (table) injectHeader(table);
  ensureBulkBar();
  updateBulkBar();
}

function init() {
  enhanceAll();
  document.addEventListener('change', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.classList.contains('sss-select')) {
      updateBulkBar();
    }
  });
  // The table re-renders on load (XHR), pagination, filtering, and after each
  // save (Strava rewrites row content, wiping our elements) — re-enhance,
  // coalesced to one pass per frame. All injections are idempotent.
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      enhanceAll();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

if (typeof module !== 'undefined' && module.exports) {
  // Test environment (bun test).
  module.exports = { getSportOptions, getCurrentSport, isRowBusy, hasRowError, getRowSport };
} else {
  init();
}
