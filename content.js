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

function convertAll() {
  for (const row of document.querySelectorAll(ROW_SELECTOR)) {
    const cell = row.querySelector(SPORT_CELL_SELECTOR);
    if (cell) convertCell(cell, row);
  }
}

function init() {
  convertAll();
  // The table re-renders on load (XHR), pagination, filtering, and after each
  // save (Strava rewrites the cell text, wiping our select) — re-convert,
  // coalesced to one pass per frame. convertCell is idempotent.
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      convertAll();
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
