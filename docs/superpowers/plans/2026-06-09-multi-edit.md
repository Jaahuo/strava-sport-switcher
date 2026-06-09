# Multi-Edit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bulk sport change on `/athlete/training`: row checkboxes + header select-all + bulk bar (sport select + Apply), applied strictly sequentially through Strava's quick-edit.

**Architecture:** Everything stays in `content.js`. New pure helpers (`isRowBusy`, `hasRowError`, `getRowSport`) detect row save state and current sport; glue injects a checkbox column and bulk bar (idempotently, from the existing MutationObserver pass) and runs the apply loop: per selected row `applySport` → poll until the row is idle / errored / timed out → next row. Sequential processing is the rate limit — next save starts only after the previous completes (max 20 rows/page, no artificial pause).

**Tech Stack:** Vanilla JS (no build), MV3 content script, `bun test` + happy-dom.

**Deviation from spec:** completion detection uses a 250 ms poll loop instead of a MutationObserver — simpler, equivalent at this scale (≤20 rows, human-driven).

**Spec:** `docs/superpowers/specs/2026-06-09-multi-edit-design.md`

---

## File structure

```
content.js            constants + pure helpers + injection glue + apply loop (all changes here)
content.css           bulk bar + checkbox column styles
tests/content.test.js fixture gains updating-col + error div; tests for new pure helpers
README.md             usage section gains bulk editing
manifest.json         version bump to 0.2.0
```

Branch: `git checkout -b feature/multi-edit` from `main` before Task 1.

---

### Task 1: Pure helpers — `isRowBusy`, `hasRowError`, `getRowSport` (TDD)

**Files:**
- Modify: `tests/content.test.js`
- Modify: `content.js`

- [ ] **Step 1: Extend the fixture in `tests/content.test.js`**

Replace the `<td class="edit-col" ...>` block inside `ROW_HTML` so the row also carries the updating spinner cell and the quick-edit error div (both present in real markup):

```js
  <td class="updating-col" colspan="8" style="display: none;">
    <div class="spinner sm"><div class="graphic"></div></div>
  </td>
  <td class="edit-col" colspan="8" style="display: none;">
    <form>
      <table class="table-layout table-activity-edit"><tbody><tr>
        <td style="display: none;">
          <div class="form-group">
            <label for="type">Sport</label>
            <select name="sport_type" id="sport_type" class="sport-type form-control">
              <option value="Ride">Ride</option>
              <option value="Run">Run</option>
              <option value="MountainBikeRide">Mountain Bike Ride</option>
              <option value="Soccer">Football (Soccer)</option>
              <option value="NordicSki">Nordic Ski</option>
            </select>
          </div>
        </td>
        <td class="edit-actions" style="display: none;">
          <button class="btn btn-default btn-sm" type="submit">Save</button>
          <button class="btn btn-link cancel ml-sm">Cancel</button>
          <div class="message error" style="display: none;"></div>
        </td>
      </tr></tbody></table>
    </form>
  </td>
```

(The `updating-col` td goes right before the existing `edit-col` td; the `message error` div is appended inside `td.edit-actions`.)

- [ ] **Step 2: Write the failing tests**

Append to `tests/content.test.js` (and add the new names to the `require` destructure at the top: `const { getSportOptions, getCurrentSport, isRowBusy, hasRowError, getRowSport } = require('../content.js');`):

```js
describe('isRowBusy', () => {
  test('false when editor and spinner are hidden', () => {
    expect(isRowBusy(makeRow())).toBe(false);
  });

  test('true when the quick-edit editor is open', () => {
    const row = makeRow();
    row.querySelector('td.edit-col').style.display = '';
    expect(isRowBusy(row)).toBe(true);
  });

  test('true when the saving spinner is visible', () => {
    const row = makeRow();
    row.querySelector('td.updating-col').style.display = 'table-cell';
    expect(isRowBusy(row)).toBe(true);
  });
});

describe('hasRowError', () => {
  test('false when the error div is hidden and empty', () => {
    expect(hasRowError(makeRow())).toBe(false);
  });

  test('true when the error div is visible with a message', () => {
    const row = makeRow();
    const err = row.querySelector('.message.error');
    err.style.display = '';
    err.textContent = 'There was a problem saving';
    expect(hasRowError(row)).toBe(true);
  });
});

describe('getRowSport', () => {
  test('reads the label-mapped value from an unconverted cell', () => {
    expect(getRowSport(makeRow('Mountain Bike Ride'))).toBe('MountainBikeRide');
  });

  test('reads the picker value from a converted cell', () => {
    const row = makeRow();
    const cell = row.querySelector('td.col-type');
    const picker = row.ownerDocument.createElement('select');
    picker.className = 'sss-picker';
    for (const value of ['Ride', 'Run']) {
      const option = row.ownerDocument.createElement('option');
      option.value = value;
      option.textContent = value;
      picker.append(option);
    }
    picker.value = 'Run';
    cell.replaceChildren(picker);
    expect(getRowSport(row)).toBe('Run');
  });
});
```

- [ ] **Step 3: Run tests to verify the new ones fail**

Run: `bun test`
Expected: 6 old pass, new ones FAIL (`isRowBusy is not a function` or similar).

- [ ] **Step 4: Implement in `content.js`**

Add to the constants block:

```js
const BUSY_CELL_SELECTOR = 'td.edit-col, td.updating-col';
const ERROR_MESSAGE_SELECTOR = 'td.edit-col .message.error';
```

Insert after `getCurrentSport`:

```js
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
```

Extend the export block:

```js
  module.exports = { getSportOptions, getCurrentSport, isRowBusy, hasRowError, getRowSport };
```

- [ ] **Step 5: Run tests to verify all pass**

Run: `bun test`
Expected: PASS, 13 tests.

- [ ] **Step 6: Commit**

```bash
git add tests/content.test.js content.js
git commit -m "feat: row busy/error detection and converted-cell sport reading"
```

---

### Task 2: Checkbox column, select-all header, bulk bar injection

**Files:**
- Modify: `content.js`
- Modify: `content.css`

DOM glue — no unit tests; verified live in Task 4.

- [ ] **Step 1: Add injection helpers to `content.js`**

Add to the constants block:

```js
const TABLE_SELECTOR = 'table#search-results';
const RESULTS_SUMMARY_SELECTOR = '.results-summary';
```

Insert after `getRowSport`:

```js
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
```

(`applyBulk` arrives in Task 3 — add a stub now so the file parses: `async function applyBulk(value) {}` placed right after `updateBulkBar`, replaced in Task 3.)

- [ ] **Step 2: Wire injection into the re-render pass**

Replace `convertAll` and `init` in `content.js`:

```js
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
```

- [ ] **Step 3: Add styles to `content.css`**

Append:

```css
td.sss-select-col,
th.sss-select-col {
  width: 28px;
  text-align: center;
  vertical-align: middle;
}

.sss-bulk-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}

.sss-bulk-bar select {
  font: inherit;
  max-width: 220px;
}
```

- [ ] **Step 4: Run tests (nothing should break)**

Run: `bun test`
Expected: PASS, 13 tests (the export-guard branch keeps `init()` out of test runs).

- [ ] **Step 5: Commit**

```bash
git add content.js content.css
git commit -m "feat: row checkboxes, select-all header, bulk bar"
```

---

### Task 3: Sequential apply loop

**Files:**
- Modify: `content.js`

- [ ] **Step 1: Implement `waitForSave` and `applyBulk`**

Replace the `applyBulk` stub with (insert `sleep` and `waitForSave` before it):

```js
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
```

- [ ] **Step 2: Run tests**

Run: `bun test`
Expected: PASS, 13 tests.

- [ ] **Step 3: Commit**

```bash
git add content.js
git commit -m "feat: sequential bulk apply with per-row save confirmation"
```

---

### Task 4: Docs, version, live verification

**Files:**
- Modify: `README.md`
- Modify: `manifest.json`

- [ ] **Step 1: Update README usage section**

Add to the `## Usage` list in `README.md`:

```markdown
- **Bulk edit:** tick the checkboxes of the activities to change (header
  checkbox selects the whole page), pick a sport in the bar above the table,
  click **Apply to N selected**. Rows are saved one at a time — the next save
  starts only after the previous one is confirmed. Failed rows stay checked
  for retry; results are summarized in the bar.
```

- [ ] **Step 2: Bump version in `manifest.json`**

```json
  "version": "0.2.0",
```

- [ ] **Step 3: Commit**

```bash
git add README.md manifest.json
git commit -m "docs: bulk edit usage, bump to 0.2.0"
```

- [ ] **Step 4: Live verification (user-driven)**

Reload extension (`edge://extensions` → ↻), refresh https://www.strava.com/athlete/training, walk:

1. Checkbox column appears; header checkbox selects/deselects the page; Apply button counts selections and is disabled at 0.
2. Select 3 rows with mixed sports, pick a sport, Apply → rows save one at a time (`Applying i/3…`), each row's editor/spinner visible briefly, final `Done: …` summary correct.
3. Include an already-matching row in the selection → counted as skipped, no save fired (no editor flash for it).
4. Per-row dropdowns still work for single edits.
5. Paginate → checkboxes/bar still present (re-injection), selection cleared.
6. Failure path: DevTools → Network → Offline mid-batch → row fails, batch continues, failed row stays checked, console error logged. Back online, re-Apply on the failed row works.
7. Visual: checkbox column doesn't break Strava's row layout (the extra column makes the edit row's `colspan=8` one short — confirm it's cosmetically acceptable).

- [ ] **Step 5: Fix anything that failed, re-run checklist, commit fixes**

```bash
git add -A
git commit -m "fix: adjust bulk edit from live verification"
```

(Skip if nothing needed fixing.)

---

### Task 5: Merge + release v0.2.0

**Files:** none (git/gh operations)

- [ ] **Step 1: Merge and push**

```bash
git checkout main
git merge --no-ff feature/multi-edit -m "Merge feature/multi-edit: bulk sport editing"
git push origin main feature/multi-edit
```

- [ ] **Step 2: Build release zip**

```bash
mkdir -p /tmp/sss-release
cp manifest.json content.js content.css README.md LICENSE /tmp/sss-release/
cd /tmp/sss-release && zip -q strava-sport-switcher.zip manifest.json content.js content.css README.md LICENSE
```

- [ ] **Step 3: Create release**

```bash
cd ~/source/personal/strava-sport-switcher
gh release create v0.2.0 /tmp/sss-release/strava-sport-switcher.zip --title "v0.2.0" \
  --notes "Bulk editing: select multiple activities with checkboxes (or the whole page via the header checkbox), pick a sport in the bar above the table, and apply to all selected. Saves run one at a time through Strava's own quick-edit; failed rows stay checked for retry."
rm -rf /tmp/sss-release
```

- [ ] **Step 4: Verify**

Run: `gh release view v0.2.0 --json assets -q '.assets[].name'`
Expected: `strava-sport-switcher.zip`
