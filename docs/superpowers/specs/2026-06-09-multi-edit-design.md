# Multi-Edit — Design

**Date:** 2026-06-09
**Status:** Approved

## Purpose

Change the sport of multiple activities at once on `https://www.strava.com/athlete/training`: select rows with checkboxes, pick a sport in a bulk bar, apply to all selected.

## UI

- New checkbox column injected as the first cell of every `tr.training-activity-row`; matching empty `th` in the table header.
- Header checkbox selects/deselects all rows on the current page.
- Bulk bar injected above the table (after `.results-summary`): sport `<select>` (options read from the first row's quick-edit form, same source as the per-row dropdowns) + an `Apply to N selected` button. Button disabled when N = 0. Bar hidden until the table has rows.
- Checkboxes and the bar are (re)injected by the existing MutationObserver pass after every table re-render; injection is idempotent.
- Selection is in-memory per rendered page. Pagination/filtering re-renders the table and clears selection (accepted limitation).

## Apply flow

1. Click Apply → button disabled, bar shows `Applying 1/N…`.
2. Rows whose sport already matches the chosen value are skipped.
3. Remaining rows are processed **strictly sequentially** — the page's `ActivityListView` is initialized with `editAll: false` (one quick-edit open at a time), and sequential processing inherently rate-limits to one in-flight request: the next save starts only after the previous row's save has completed. No artificial pause between saves (max 20 rows per page).
4. Per row: reuse `applySport(row, value)` (open quick-edit, set sport, click Save), then wait for completion — the row's `td.edit-col` returns to `display: none` / view cells visible again — detected via MutationObserver with a 15 s per-row timeout.
5. Failure (timeout, or Strava's quick-edit error message visible in the row): log to console, leave the row's checkbox checked, continue with the next row.
6. End: bar shows `Done: X changed, Y failed`; succeeded rows are unchecked (failed rows stay checked for easy retry), Apply re-enabled.

## Code layout

All in `content.js` (still small):

- Pure/testable helpers: `isRowEditing(row)` (edit-col visible?), selection helpers (`getSelectedRows`), already-matching skip logic.
- Glue: bulk bar construction, checkbox injection, sequential apply loop with completion waiting.
- `content.css`: bulk bar + checkbox column styles.

## Error handling

- No rows selected: Apply disabled, nothing to handle.
- Bulk bar/sport options unavailable (no rows yet): bar hidden.
- Per-row save failure: console.error with row identity, checkbox left checked, batch continues, counted in final `Y failed`.
- Timeout per row: 15 s, treated as failure.

## Testing

- Unit (bun test + happy-dom, real-markup fixture): `isRowEditing` for open/closed editor states, selection helpers, skip-already-matching.
- Manual live checklist: select 3 + apply, batch including already-matching rows, header select-all, failure handling (devtools offline mid-batch), re-render survival (pagination), per-row dropdowns still work.
