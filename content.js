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
