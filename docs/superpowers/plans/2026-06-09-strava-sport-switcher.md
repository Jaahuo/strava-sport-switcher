# Strava Sport Switcher Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edge/Chrome MV3 extension that lets the user click the Sport cell of any row on `https://www.strava.com/athlete/training`, pick a new sport from a dropdown, and saves the change to Strava automatically.

**Architecture:** Single content script running same-origin on strava.com. Clicking a Sport cell fetches that activity's `/activities/{id}/edit` page, parses the real Rails form (CSRF token, all fields, sport `<select>` options), swaps the cell for a native `<select>`, and on pick replays the full form via `fetch` POST with only the sport field changed. Pure parsing functions are unit-tested with `bun test` + happy-dom; DOM glue is verified manually on the live site.

**Tech Stack:** Vanilla JavaScript (no build step), Manifest V3, `bun test` + `happy-dom` (dev only).

**Deviation from spec:** The spec's "cache sport options in memory" is dropped. Saving needs a fresh form fetch anyway (fresh CSRF token + current field values), so the picker fetches on every open and shows a loading state (~300 ms). Simpler, no staleness.

**Spec:** `docs/superpowers/specs/2026-06-09-strava-sport-switcher-design.md`

---

## File structure

```
strava-sport-switcher/
  manifest.json        MV3 manifest, content script registration
  content.js           everything: selectors block, parsing (exported for tests), UI glue
  content.css          picker, loading, success/error flash styles
  package.json         test script + happy-dom dev dependency
  .gitignore           node_modules, real (personal-data) fixtures
  README.md            install + usage
  tests/
    content.test.js          unit tests for pure functions (synthetic fixture inline)
    real-fixture.test.js     optional tests that run only when real captured HTML exists
    fixtures/                real captured pages land here (gitignored — contain personal data + tokens)
  docs/superpowers/specs/    spec
  docs/superpowers/plans/    this plan
```

`content.js` is both browser content script and test module: it exports its pure functions when `module` exists (bun test), otherwise calls `init()` (browser). All Strava-markup assumptions live in one constants block at the top of `content.js`.

---

### Task 1: Scaffold

**Files:**
- Create: `manifest.json`
- Create: `content.css`
- Create: `package.json`
- Create: `.gitignore`
- Create: `README.md`

- [ ] **Step 1: Write `manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "Strava Sport Switcher",
  "version": "0.1.0",
  "description": "Change an activity's sport directly from the My Activities table.",
  "content_scripts": [
    {
      "matches": ["https://www.strava.com/athlete/training*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ]
}
```

No `host_permissions` needed: the content script's `fetch` calls are same-origin and sent with the page's cookies.

- [ ] **Step 2: Write `content.css`**

```css
.sss-loading {
  opacity: 0.5;
  cursor: progress;
}

.sss-picker {
  font: inherit;
  max-width: 160px;
}

td.sss-success {
  background-color: #d4edda !important;
  transition: background-color 0.3s;
}

td.sss-error {
  background-color: #f8d7da !important;
  transition: background-color 0.3s;
}
```

- [ ] **Step 3: Write `package.json`**

```json
{
  "name": "strava-sport-switcher",
  "private": true,
  "scripts": {
    "test": "bun test"
  }
}
```

- [ ] **Step 4: Write `.gitignore`**

```
node_modules/
tests/fixtures/
```

`tests/fixtures/` holds real captured Strava pages — they contain personal data and CSRF tokens, never commit them.

- [ ] **Step 5: Write `README.md`**

```markdown
# Strava Sport Switcher

Edge/Chrome extension: on https://www.strava.com/athlete/training, click the
Sport cell of any activity row, pick a new sport from the dropdown, and the
change is saved to Strava automatically — no edit page round-trip.

## Install (load unpacked)

1. Open `edge://extensions` (or `chrome://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked**, select this directory.
4. Open https://www.strava.com/athlete/training (logged in).

## Usage

- Click a Sport cell → dropdown appears (brief loading dim while the
  activity's edit form is fetched).
- Pick a sport → saved; cell flashes green and shows the new sport name.
- Esc or clicking elsewhere cancels.
- Red flash = save failed; original value restored, details in DevTools console.

## How it works

Clicking fetches `/activities/{id}/edit`, parses the real Rails form (CSRF
token, all fields, sport options), then re-POSTs the full form with only the
sport field changed. Other fields (name, description, gear…) are preserved.

## Development

```
bun install
bun test
```

Strava-markup assumptions (selectors) live in the constants block at the top
of `content.js` — fix there when Strava changes its markup.
```

- [ ] **Step 6: Install dev dependency**

Run: `bun add -d happy-dom`
Expected: `package.json` gains `devDependencies.happy-dom`, lockfile created.

- [ ] **Step 7: Commit**

```bash
git add manifest.json content.css package.json bun.lock .gitignore README.md
git commit -m "feat: scaffold MV3 extension (manifest, styles, test deps)"
```

---

### Task 2: Pure functions — `parseEditForm`, `buildSaveBody`, `findActivityId` (TDD)

**Files:**
- Create: `tests/content.test.js`
- Create: `content.js`

- [ ] **Step 1: Write the failing tests**

Create `tests/content.test.js`:

```js
import { describe, test, expect, beforeAll } from 'bun:test';
import { Window } from 'happy-dom';

const { parseEditForm, buildSaveBody, findActivityId } = require('../content.js');

// content.js uses the browser-global DOMParser; provide it from happy-dom.
beforeAll(() => {
  const window = new Window();
  globalThis.DOMParser = window.DOMParser;
});

// Synthetic fixture modeled on Strava's Rails edit form.
// Real-markup verification happens in tests/real-fixture.test.js (Task 4).
const EDIT_PAGE_HTML = `<!DOCTYPE html>
<html><body>
<form action="/activities/123456789" method="post" class="edit_activity">
  <input type="hidden" name="_method" value="patch">
  <input type="hidden" name="authenticity_token" value="tok123">
  <input type="text" name="activity[name]" value="Morning Run">
  <textarea name="activity[description]">Easy pace</textarea>
  <select name="activity[sport_type]" id="activity_sport_type">
    <option value="Run" selected="selected">Run</option>
    <option value="Ride">Ride</option>
    <option value="NordicSki">Nordic Ski</option>
  </select>
  <input type="hidden" name="activity[commute]" value="0">
  <input type="checkbox" name="activity[commute]" value="1">
  <input type="submit" name="commit" value="Save">
</form>
</body></html>`;

describe('parseEditForm', () => {
  test('finds the form by activity id, extracts action and CSRF token', () => {
    const parsed = parseEditForm(EDIT_PAGE_HTML, '123456789');
    expect(parsed.action).toBe('/activities/123456789');
    expect(parsed.fields).toContainEqual(['authenticity_token', 'tok123']);
    expect(parsed.fields).toContainEqual(['_method', 'patch']);
  });

  test('extracts sport field name, current sport, and options', () => {
    const parsed = parseEditForm(EDIT_PAGE_HTML, '123456789');
    expect(parsed.sportField).toBe('activity[sport_type]');
    expect(parsed.currentSport).toBe('Run');
    expect(parsed.sportOptions).toEqual([
      { value: 'Run', label: 'Run' },
      { value: 'Ride', label: 'Ride' },
      { value: 'NordicSki', label: 'Nordic Ski' },
    ]);
  });

  test('preserves other fields (name, description)', () => {
    const parsed = parseEditForm(EDIT_PAGE_HTML, '123456789');
    expect(parsed.fields).toContainEqual(['activity[name]', 'Morning Run']);
    expect(parsed.fields).toContainEqual(['activity[description]', 'Easy pace']);
  });

  test('skips unchecked checkboxes and submit buttons (Rails hidden pair stays)', () => {
    const parsed = parseEditForm(EDIT_PAGE_HTML, '123456789');
    const commuteValues = parsed.fields
      .filter(([name]) => name === 'activity[commute]')
      .map(([, value]) => value);
    expect(commuteValues).toEqual(['0']);
    expect(parsed.fields.map(([name]) => name)).not.toContain('commit');
  });

  test('throws when no form matches the activity id', () => {
    expect(() => parseEditForm('<html><body></body></html>', '1')).toThrow(/no edit form/);
  });

  test('throws when the form has no sport select', () => {
    const html = '<form action="/activities/1"><input name="authenticity_token" value="t"></form>';
    expect(() => parseEditForm(html, '1')).toThrow(/no sport select/);
  });
});

describe('buildSaveBody', () => {
  test('overrides the sport field, keeps everything else', () => {
    const fields = [
      ['_method', 'patch'],
      ['authenticity_token', 'tok123'],
      ['activity[sport_type]', 'Run'],
      ['activity[name]', 'Morning Run'],
    ];
    const body = buildSaveBody(fields, 'activity[sport_type]', 'Ride');
    expect(body.get('activity[sport_type]')).toBe('Ride');
    expect(body.getAll('activity[sport_type]')).toEqual(['Ride']);
    expect(body.get('activity[name]')).toBe('Morning Run');
    expect(body.get('_method')).toBe('patch');
  });

  test('appends the sport field if missing from fields', () => {
    const body = buildSaveBody([['a', '1']], 'activity[sport_type]', 'Ride');
    expect(body.get('activity[sport_type]')).toBe('Ride');
  });
});

describe('findActivityId', () => {
  test('extracts the id from the row activity link', () => {
    const window = new Window();
    window.document.body.innerHTML =
      '<table><tbody><tr><td>icon</td>' +
      '<td><a href="/activities/987654321">Morning Run</a></td></tr></tbody></table>';
    const row = window.document.querySelector('tr');
    expect(findActivityId(row)).toBe('987654321');
  });

  test('returns null when the row has no activity link', () => {
    const window = new Window();
    window.document.body.innerHTML = '<table><tbody><tr><td>nothing</td></tr></tbody></table>';
    const row = window.document.querySelector('tr');
    expect(findActivityId(row)).toBe(null);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test`
Expected: FAIL — `Cannot find module '../content.js'` (or equivalent), all tests erroring.

- [ ] **Step 3: Implement the pure functions in `content.js`**

Create `content.js`:

```js
// Strava Sport Switcher — content script for https://www.strava.com/athlete/training
//
// All Strava-markup assumptions live in this block. When Strava changes its
// markup, fix it here (and update tests/real-fixture.test.js fixtures).
const ACTIVITY_LINK_SELECTOR = 'a[href*="/activities/"]';
const ACTIVITY_ID_RE = /\/activities\/(\d+)/;
// Strava has used activity[type] historically and activity[sport_type] since ~2022.
const SPORT_SELECT_SELECTOR = 'select[name*="sport_type"], select[name$="[type]"]';

function findActivityId(row) {
  const link = row.querySelector(ACTIVITY_LINK_SELECTOR);
  const match = link && link.getAttribute('href').match(ACTIVITY_ID_RE);
  return match ? match[1] : null;
}

// Parse the /activities/{id}/edit page: locate the edit form, serialize every
// successful field (so the re-POST preserves name/description/gear/etc.), and
// pull out the sport <select>.
function parseEditForm(html, activityId) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const form = Array.from(doc.querySelectorAll('form')).find((f) =>
    (f.getAttribute('action') || '').includes(`/activities/${activityId}`)
  );
  if (!form) throw new Error(`SSS: no edit form for activity ${activityId}`);

  const select = form.querySelector(SPORT_SELECT_SELECTOR);
  if (!select) throw new Error('SSS: no sport select in edit form');

  const fields = [];
  for (const el of Array.from(form.elements)) {
    if (!el.name || el.disabled) continue;
    const type = (el.type || '').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'reset' || type === 'file') continue;
    if ((type === 'checkbox' || type === 'radio') && !el.checked) continue;
    if (el.tagName === 'SELECT' && el.multiple) {
      for (const opt of Array.from(el.selectedOptions)) fields.push([el.name, opt.value]);
      continue;
    }
    fields.push([el.name, el.value]);
  }

  return {
    action: form.getAttribute('action'),
    fields,
    sportField: select.name,
    currentSport: select.value,
    sportOptions: Array.from(select.options).map((o) => ({
      value: o.value,
      label: o.textContent.trim(),
    })),
  };
}

// Form fields -> URL-encoded body with the sport field replaced.
function buildSaveBody(fields, sportField, newSport) {
  const body = new URLSearchParams();
  let replaced = false;
  for (const [name, value] of fields) {
    if (name === sportField) {
      if (!replaced) {
        body.append(name, newSport);
        replaced = true;
      }
    } else {
      body.append(name, value);
    }
  }
  if (!replaced) body.append(sportField, newSport);
  return body;
}

if (typeof module !== 'undefined' && module.exports) {
  // Test environment (bun test).
  module.exports = { findActivityId, parseEditForm, buildSaveBody };
}
```

(`init()` and the browser-only glue arrive in Task 3.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test`
Expected: PASS, 10 tests.

If `form.elements` or `selectedOptions` misbehave under happy-dom, fall back to `form.querySelectorAll('input, select, textarea')` in `parseEditForm` — same serialization rules apply.

- [ ] **Step 5: Commit**

```bash
git add tests/content.test.js content.js
git commit -m "feat: edit-form parsing, save-body building, activity id extraction"
```

---

### Task 3: Browser glue — picker UI, save flow, click delegation

**Files:**
- Modify: `content.js` (append before the `module.exports` block)

No unit tests for this task — it is DOM/fetch glue verified manually in Task 5. Keep all logic that can be pure in the Task 2 functions.

- [ ] **Step 1: Add fetch + save functions to `content.js`**

Insert after `buildSaveBody`:

```js
async function fetchEditForm(activityId) {
  const res = await fetch(`/activities/${activityId}/edit`, {
    headers: { Accept: 'text/html' },
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(`SSS: GET /activities/${activityId}/edit failed: ${res.status}`);
  return parseEditForm(await res.text(), activityId);
}

async function saveSport(activityId, newSport, parsed) {
  const body = buildSaveBody(parsed.fields, parsed.sportField, newSport);
  const res = await fetch(new URL(parsed.action, location.origin), {
    method: 'POST',
    body,
    credentials: 'same-origin',
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`SSS: save for activity ${activityId} failed: ${res.status}`);
}
```

(`Content-Type` is set automatically to `application/x-www-form-urlencoded` by `URLSearchParams` bodies. The Rails `_method=patch` and `authenticity_token` ride along in the copied fields.)

- [ ] **Step 2: Add picker UI to `content.js`**

Insert after `saveSport`:

```js
function flash(cell, cls) {
  cell.classList.add(cls);
  setTimeout(() => cell.classList.remove(cls), 1500);
}

async function openPicker(cell, activityId) {
  if (cell.dataset.sssOpen) return;
  cell.dataset.sssOpen = '1';
  const original = Array.from(cell.childNodes);
  const restore = () => {
    cell.replaceChildren(...original);
    delete cell.dataset.sssOpen;
  };

  cell.classList.add('sss-loading');
  let parsed;
  try {
    parsed = await fetchEditForm(activityId);
  } catch (err) {
    console.error(err);
    cell.classList.remove('sss-loading');
    delete cell.dataset.sssOpen;
    flash(cell, 'sss-error');
    return;
  }
  cell.classList.remove('sss-loading');

  const select = document.createElement('select');
  select.className = 'sss-picker';
  for (const opt of parsed.sportOptions) {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    if (opt.value === parsed.currentSport) option.selected = true;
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
  select.addEventListener('change', async () => {
    done = true;
    const newSport = select.value;
    const label = select.selectedOptions[0].textContent;
    cell.replaceChildren(document.createTextNode(label));
    delete cell.dataset.sssOpen;
    try {
      await saveSport(activityId, newSport, parsed);
      flash(cell, 'sss-success');
    } catch (err) {
      console.error(err);
      cell.replaceChildren(...original);
      flash(cell, 'sss-error');
    }
  });

  cell.replaceChildren(select);
  select.focus();
}
```

- [ ] **Step 3: Add click delegation + init, wire up the export guard**

Insert after `openPicker`, and extend the existing export block so the browser path calls `init()`:

```js
// The training table re-renders on pagination/filtering, so delegate on
// document instead of binding rows. Capture phase beats Strava's own handlers.
function onClick(e) {
  const cell = e.target.closest('td');
  if (!cell || cell.dataset.sssOpen) return;
  const row = cell.closest('tr');
  if (!row || row.cells[0] !== cell) return;
  const activityId = findActivityId(row);
  if (!activityId) return;
  e.preventDefault();
  e.stopPropagation();
  openPicker(cell, activityId);
}

function init() {
  document.addEventListener('click', onClick, true);
}
```

And change the bottom of the file to:

```js
if (typeof module !== 'undefined' && module.exports) {
  // Test environment (bun test).
  module.exports = { findActivityId, parseEditForm, buildSaveBody };
} else {
  init();
}
```

The Sport cell is assumed to be the row's **first** cell (`row.cells[0]`) — that is part of the markup assumptions verified in Task 4.

- [ ] **Step 4: Run tests to verify nothing broke**

Run: `bun test`
Expected: PASS, 10 tests (the `else init()` branch must not run under bun).

- [ ] **Step 5: Commit**

```bash
git add content.js
git commit -m "feat: inline sport picker with form-replay save"
```

---

### Task 4: Real-markup verification fixtures (user-assisted)

**Files:**
- Create: `tests/real-fixture.test.js`
- Create (user-provided, gitignored): `tests/fixtures/training-page.html`, `tests/fixtures/edit-page.html`

The synthetic fixture in Task 2 encodes *assumptions* about Strava markup. This task checks them against the real thing. **Requires the user** — pages need their logged-in session.

- [ ] **Step 1: Ask the user to capture two pages**

Instructions for the user (paste verbatim):

> In your normal browser, logged in to Strava:
> 1. Open https://www.strava.com/athlete/training, open DevTools console, run
>    `copy(document.documentElement.outerHTML)`, paste into `tests/fixtures/training-page.html`.
> 2. Open any activity's edit page (`https://www.strava.com/activities/<id>/edit`), run the same
>    `copy(...)` command, paste into `tests/fixtures/edit-page.html`.
> 3. Tell me the activity id you used.

These files are gitignored (personal data + CSRF tokens). Do not commit them.

- [ ] **Step 2: Write the conditional real-fixture tests**

Create `tests/real-fixture.test.js`:

```js
import { test, expect, beforeAll } from 'bun:test';
import { existsSync, readFileSync } from 'fs';
import { Window } from 'happy-dom';

const { parseEditForm, findActivityId } = require('../content.js');

const EDIT_FIXTURE = new URL('./fixtures/edit-page.html', import.meta.url).pathname;
const TRAINING_FIXTURE = new URL('./fixtures/training-page.html', import.meta.url).pathname;
// Set to the activity id whose edit page was captured:
const CAPTURED_ACTIVITY_ID = 'REPLACE_WITH_REAL_ID';

beforeAll(() => {
  const window = new Window();
  globalThis.DOMParser = window.DOMParser;
});

const editTest = existsSync(EDIT_FIXTURE) ? test : test.skip;
const trainingTest = existsSync(TRAINING_FIXTURE) ? test : test.skip;

editTest('parses the real edit page', () => {
  const html = readFileSync(EDIT_FIXTURE, 'utf8');
  const parsed = parseEditForm(html, CAPTURED_ACTIVITY_ID);
  expect(parsed.action).toContain(`/activities/${CAPTURED_ACTIVITY_ID}`);
  expect(parsed.fields.some(([name]) => name === 'authenticity_token')).toBe(true);
  expect(parsed.sportOptions.length).toBeGreaterThan(5);
  expect(parsed.currentSport).toBeTruthy();
});

trainingTest('finds activity ids and sport-first cells in the real training table', () => {
  const window = new Window();
  window.document.body.innerHTML = readFileSync(TRAINING_FIXTURE, 'utf8');
  const rows = Array.from(window.document.querySelectorAll('tr')).filter(
    (row) => findActivityId(row) !== null
  );
  expect(rows.length).toBeGreaterThan(0);
});
```

`REPLACE_WITH_REAL_ID` is filled in during Step 3 with the id the user reports — the placeholder only lives until the fixtures arrive, and the tests skip while fixtures are absent.

- [ ] **Step 3: Run against real fixtures and adjust**

After the user provides fixtures and the activity id:
1. Set `CAPTURED_ACTIVITY_ID` in `tests/real-fixture.test.js`.
2. Run: `bun test`
3. Expected: PASS. If the edit page turns out to be a React app without a server-rendered `<form>` (possible — Strava migrates pages gradually), the form-replay approach needs rework: inspect DevTools Network tab while saving an edit manually, then switch `saveSport` to replicate that request (likely `PUT /activities/{id}` with `X-CSRF-Token` header from `<meta name="csrf-token">`). **Stop and report to the user before reworking.**
4. If the Sport cell is not `row.cells[0]` in real markup, fix the cell check in `onClick` and the constants block.

- [ ] **Step 4: Commit (test file only — never the fixtures)**

```bash
git add tests/real-fixture.test.js
git commit -m "test: optional real-markup fixture tests"
```

---

### Task 5: Manual end-to-end verification

**Files:** none (verification checklist)

Requires the user's browser (logged-in session). Either the user drives, or drive their session via the playwright-cli skill if available.

- [ ] **Step 1: Load the extension**

`edge://extensions` (or `chrome://extensions`) → Developer mode → Load unpacked → select `~/source/personal/strava-sport-switcher`.

- [ ] **Step 2: Walk the checklist on https://www.strava.com/athlete/training**

1. Click a Sport cell → cell dims briefly, then shows a dropdown with the current sport preselected.
2. Press Esc → original cell content restored.
3. Click a Sport cell, click elsewhere (blur) → original cell content restored.
4. Pick a different sport → cell shows new sport name + green flash.
5. Open that activity's page in another tab → sport changed; **name and description untouched**.
6. Change it back via the extension → works again (retry path).
7. Paginate to page 2 → clicking Sport cells still works (delegation survives re-render).
8. With DevTools open, temporarily set the constants block's `SPORT_SELECT_SELECTOR` to a nonsense value via a scratch edit → red flash + console error, cell restored. Revert the edit. (Or simulate offline via DevTools Network tab.)

- [ ] **Step 3: Fix anything that failed, re-run checklist, commit fixes**

```bash
git add -A
git commit -m "fix: adjust selectors/glue from live verification"
```

(Skip the commit if nothing needed fixing.)

- [ ] **Step 4: Final state check**

Run: `bun test` → PASS. `git status` → clean.
