# Strava Sport Switcher

A tiny Chrome/Edge extension that turns the **Sport** column on Strava's
[My Activities](https://www.strava.com/athlete/training) page into dropdowns,
so you can change an activity's sport with a single click — no trip to the
edit page.

Pick a new sport from the dropdown and the change is saved immediately through
Strava's own quick-edit mechanism. All other activity fields (title,
description, gear, tags…) are left untouched.

## Install

The extension is installed manually ("Load unpacked") — it is not in the
Chrome Web Store.

1. Download the latest `strava-sport-switcher.zip` from
   [Releases](https://github.com/Jaahuo/strava-sport-switcher/releases) and
   extract it somewhere permanent (the browser loads it from that folder), or
   clone this repository.
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
3. Enable **Developer mode** (toggle in the corner).
4. Click **Load unpacked** and select the extracted/cloned folder.
5. Open <https://www.strava.com/athlete/training> (logged in).

To update, download the new release into the same folder and click the
reload (↻) button on the extension card.

## Usage

- Every Sport cell on the My Activities table is a dropdown showing the
  activity's current sport.
- Pick a different sport → saved; the row briefly shows Strava's own
  editor/spinner, then re-renders with the new sport.
- Picking the current sport again is a no-op.
- Errors surface through Strava's own quick-edit error message.
- **Bulk edit:** tick the checkboxes of the activities to change (header
  checkbox selects the whole page), pick a sport in the bar above the table,
  click **Apply to N selected**. Rows are saved one at a time — the next save
  starts only after the previous one is confirmed. Failed rows stay checked
  for retry; results are summarized in the bar.

## How it works

Each row on the My Activities page already contains Strava's hidden quick-edit
form. The extension reads the sport options from it, replaces the Sport cell
text with a dropdown, and on pick drives Strava's own editor: open quick-edit,
set the sport select, click Save. Strava's JS handles the request, CSRF, and
row update.

No data leaves your browser, no external requests are made, and no Strava API
keys are needed — the extension only automates clicks on the page you are
already on.

## Caveats

- Unofficial. Not affiliated with Strava.
- Relies on the current markup of the My Activities page; if Strava changes
  it, the extension stops working until the selectors at the top of
  `content.js` are updated.

## Development

```
bun install
bun test
```

Strava-markup assumptions (selectors) live in the constants block at the top
of `content.js` — fix there when Strava changes its markup. Unit tests run
against a fixture copied from real page markup.

## License

[MIT](LICENSE)
