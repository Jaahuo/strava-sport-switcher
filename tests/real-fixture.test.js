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
