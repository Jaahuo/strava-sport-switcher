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

if (typeof module !== 'undefined' && module.exports) {
  // Test environment (bun test).
  module.exports = { findActivityId, parseEditForm, buildSaveBody };
} else {
  init();
}
