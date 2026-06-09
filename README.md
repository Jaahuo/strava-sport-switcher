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

- Click a Sport cell → dropdown appears with the current sport preselected.
- Pick a sport → saved via Strava's own quick-edit; the row briefly shows
  Strava's editor/spinner, then re-renders with the new sport.
- Esc or clicking elsewhere cancels. Picking the current sport again is a no-op.
- Errors surface through Strava's own quick-edit error message.

## How it works

Each row on the page already contains Strava's hidden quick-edit form. The
extension reads the sport options from it, shows a minimal dropdown in the
Sport cell, and on pick drives Strava's own editor: open quick-edit, set the
sport select, click Save. Strava's JS handles the request, CSRF, and row
update — other fields (name, description, gear…) are untouched.

## Development

```
bun install
bun test
```

Strava-markup assumptions (selectors) live in the constants block at the top
of `content.js` — fix there when Strava changes its markup.
