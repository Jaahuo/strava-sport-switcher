# Strava Sport Switcher — Design

**Date:** 2026-06-09
**Status:** Approved

## Purpose

Browser extension (Edge/Chrome) for `https://www.strava.com/athlete/training`. Clicking the Sport column of any activity row opens an inline dropdown of available sports; picking one saves the change to Strava automatically — no trip to the activity edit page.

## Architecture

- Manifest V3 extension, vanilla JavaScript, no build step. Installed via "Load unpacked".
- Single content script matching `https://www.strava.com/athlete/training*`.
- No background service worker, no options page. The content script runs same-origin on strava.com, so session cookies and CSRF tokens are available to plain `fetch` calls.

## Interaction flow

1. Content script attaches a delegated click handler for Sport column cells on a stable ancestor of the training table. The table re-renders on pagination/filtering (XHR), so delegation plus a MutationObserver fallback keeps handlers working without re-binding per row.
2. Clicking a Sport cell swaps the cell content for a native `<select>` listing all sports, with the activity's current sport preselected. Escape or blur cancels and restores the original cell content.
3. Choosing a sport triggers the save. On success the cell shows the new sport name with a brief green flash. On failure the old value is restored with a red flash and the error is logged to the console.

## Save mechanism (drive built-in quick-edit) — revised 2026-06-09 after real-markup review

Real training-page markup showed each row already contains Strava's hidden quick-edit form (`td.edit-col form` with `select[name="sport_type"]` and a Save button), opened by the row's `button.quick-edit`. The original plan (fetch + replay `/activities/{id}/edit`) was dropped in favor of driving this built-in editor — no fetch, no CSRF handling, no endpoint assumptions:

1. Read sport options (value + label) from the row's hidden quick-edit `select[name="sport_type"]`.
2. Resolve the current sport by matching the Sport cell's display label against option labels.
3. On pick: restore the cell, click the row's `button.quick-edit` (Strava initializes the editor from the activity model), then on the next frame set the sport select, dispatch a bubbling `change` event, and click the editor's Save button.
4. Strava's own JS performs the save, shows its spinner, re-renders the row on success, and shows its error message on failure. The editor row is briefly visible during the save.

## Error handling

- Missing quick-edit controls or sport options in a row: `console.error`, no action taken.
- Save failures surface through Strava's own quick-edit error display. No extension-side retry — clicking the cell again is the retry.

## Files

```
strava-sport-switcher/
  manifest.json
  content.js
  content.css   (dropdown + success/error flash styles)
  README.md
  docs/superpowers/specs/   (this spec, plans)
```

## Known risk / first implementation step

The exact DOM selectors of the training table (Sport column, row activity links) and the edit form (field names, sport select id) are unknown until the live, logged-in pages are inspected. First implementation task is capturing real markup from `athlete/training` and one `/activities/{id}/edit` page (via playwright-cli session or pasted HTML), then locking selectors against it. Selectors live in one constants block at the top of `content.js` for easy repair when Strava changes markup.

## Testing

Manual verification: load unpacked, open the training page, change a sport, confirm the change on the activity page and that other fields (name, description) are untouched. Repeat across a pagination boundary.
