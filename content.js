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

function openPicker(cell, row) {
  const options = getSportOptions(row);
  if (!options || options.length === 0) {
    console.error('SSS: no sport options in row', row);
    return;
  }
  const current = getCurrentSport(row, options);

  cell.dataset.sssOpen = '1';
  const original = Array.from(cell.childNodes);
  const restore = () => {
    cell.replaceChildren(...original);
    delete cell.dataset.sssOpen;
  };

  const select = document.createElement('select');
  select.className = 'sss-picker';
  for (const opt of options) {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    if (opt.value === current) option.selected = true;
    select.append(option);
  }

  let done = false;
  select.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      done = true;
      restore();
    }
  });
  select.addEventListener('blur', () => {
    if (!done) {
      done = true;
      restore();
    }
  });
  select.addEventListener('change', () => {
    done = true;
    const value = select.value;
    restore();
    if (value !== current) applySport(row, value);
  });

  cell.replaceChildren(select);
  select.focus();
}

// The table re-renders on pagination/filtering, so delegate on document.
// Capture phase beats Strava's own handlers.
function onClick(e) {
  const cell = e.target.closest('td');
  if (!cell || !cell.matches(SPORT_CELL_SELECTOR) || cell.dataset.sssOpen) return;
  const row = cell.closest(ROW_SELECTOR);
  if (!row) return;
  e.preventDefault();
  e.stopPropagation();
  openPicker(cell, row);
}

function init() {
  document.addEventListener('click', onClick, true);
}

if (typeof module !== 'undefined' && module.exports) {
  // Test environment (bun test).
  module.exports = { getSportOptions, getCurrentSport };
} else {
  init();
}
