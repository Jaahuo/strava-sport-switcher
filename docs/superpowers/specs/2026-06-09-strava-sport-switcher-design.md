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

## Save mechanism (hybrid form replay)

1. Extract the activity id from the row's `/activities/{id}` link.
2. `GET /activities/{id}/edit`, parse the returned HTML form:
   - `authenticity_token` (Rails CSRF)
   - all form fields (so unrelated fields like name/description are preserved)
   - the sport `<select>` options (canonical sport list and values)
3. Cache the sport options in memory after the first fetch; subsequent clicks open the dropdown instantly.
4. Build `FormData` from all parsed fields, override the sport value, `POST` to the form's `action` URL. The hidden `_method=patch` field is included automatically because all fields are copied.
5. Treat a 2xx response or redirect as success.

## Error handling

- Fetch failure, parse failure, or non-OK response: revert the cell to its previous value, flash red, `console.error` with details.
- No automatic retry — clicking the cell again is the retry.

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
