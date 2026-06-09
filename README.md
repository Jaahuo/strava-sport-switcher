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
