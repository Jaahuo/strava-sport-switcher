import { describe, test, expect, beforeAll } from 'bun:test';
import { Window } from 'happy-dom';

const { parseEditForm, buildSaveBody, findActivityId } = require('../content.js');

// content.js uses the browser-global DOMParser; provide it from happy-dom.
beforeAll(() => {
  const window = new Window();
  globalThis.DOMParser = window.DOMParser;
});

// Synthetic fixture modeled on Strava's Rails edit form.
// Real-markup verification happens in tests/real-fixture.test.js.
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
