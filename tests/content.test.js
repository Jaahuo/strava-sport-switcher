import { describe, test, expect } from 'bun:test';
import { Window } from 'happy-dom';

const {
  getSportOptions,
  getCurrentSport,
  isRowBusy,
  hasRowError,
  getRowSport,
} = require('../content.js');

// Trimmed copy of a real training-page row (captured 2026-06-09): view cells,
// quick-edit button, and the hidden quick-edit form with the sport select.
const ROW_HTML = `
<table><tbody>
<tr class="training-activity-row">
  <td class="view-col col-type" data-field-name="sport_type" style="display: table-cell;">Ride</td>
  <td class="view-col col-title" style="display: table-cell;">
    <a data-field-name="name" href="https://www.strava.com/activities/18854323417">Morning Ride</a>
  </td>
  <td class="view-col col-actions" style="display: table-cell;">
    <ul class="list-inline bottomless">
      <li><button class="btn btn-link btn-xs quick-edit">Edit</button></li>
      <li><button class="btn btn-link btn-xs delete">Delete</button></li>
    </ul>
  </td>
  <td class="updating-col" colspan="8" style="display: none;">
    <div class="spinner sm"><div class="graphic"></div></div>
  </td>
  <td class="edit-col" colspan="8" style="display: none;">
    <form>
      <table class="table-layout table-activity-edit"><tbody><tr>
        <td style="display: none;">
          <div class="form-group">
            <label for="type">Sport</label>
            <select name="sport_type" id="sport_type" class="sport-type form-control">
              <option value="Ride">Ride</option>
              <option value="Run">Run</option>
              <option value="MountainBikeRide">Mountain Bike Ride</option>
              <option value="Soccer">Football (Soccer)</option>
              <option value="NordicSki">Nordic Ski</option>
            </select>
          </div>
        </td>
        <td class="edit-actions" style="display: none;">
          <button class="btn btn-default btn-sm" type="submit">Save</button>
          <button class="btn btn-link cancel ml-sm">Cancel</button>
          <div class="message error" style="display: none;"></div>
        </td>
      </tr></tbody></table>
    </form>
  </td>
</tr>
</tbody></table>`;

function makeRow(sportLabel) {
  const window = new Window();
  window.document.body.innerHTML = ROW_HTML;
  const row = window.document.querySelector('tr.training-activity-row');
  if (sportLabel !== undefined) {
    row.querySelector('td.col-type').textContent = sportLabel;
  }
  return row;
}

describe('getSportOptions', () => {
  test('reads value/label pairs from the row quick-edit select', () => {
    const options = getSportOptions(makeRow());
    expect(options).toEqual([
      { value: 'Ride', label: 'Ride' },
      { value: 'Run', label: 'Run' },
      { value: 'MountainBikeRide', label: 'Mountain Bike Ride' },
      { value: 'Soccer', label: 'Football (Soccer)' },
      { value: 'NordicSki', label: 'Nordic Ski' },
    ]);
  });

  test('returns null when the row has no quick-edit sport select', () => {
    const window = new Window();
    window.document.body.innerHTML =
      '<table><tbody><tr class="training-activity-row"><td class="view-col col-type">Ride</td></tr></tbody></table>';
    const row = window.document.querySelector('tr');
    expect(getSportOptions(row)).toBe(null);
  });
});

describe('getCurrentSport', () => {
  test('maps the cell label to the option value when they match', () => {
    const row = makeRow();
    expect(getCurrentSport(row, getSportOptions(row))).toBe('Ride');
  });

  test('maps multi-word labels to their value', () => {
    const row = makeRow('Mountain Bike Ride');
    expect(getCurrentSport(row, getSportOptions(row))).toBe('MountainBikeRide');
  });

  test('maps labels that differ from the value', () => {
    const row = makeRow('Football (Soccer)');
    expect(getCurrentSport(row, getSportOptions(row))).toBe('Soccer');
  });

  test('returns null for an unknown label', () => {
    const row = makeRow('Quidditch');
    expect(getCurrentSport(row, getSportOptions(row))).toBe(null);
  });
});

describe('isRowBusy', () => {
  test('false when editor and spinner are hidden', () => {
    expect(isRowBusy(makeRow())).toBe(false);
  });

  test('true when the quick-edit editor is open', () => {
    const row = makeRow();
    row.querySelector('td.edit-col').style.display = '';
    expect(isRowBusy(row)).toBe(true);
  });

  test('true when the saving spinner is visible', () => {
    const row = makeRow();
    // happy-dom's CSS parser drops 'table-cell' when assigned via
    // .style.display — set the style attribute the way Strava's inline
    // styles arrive instead.
    row.querySelector('td.updating-col').setAttribute('style', 'display: table-cell;');
    expect(isRowBusy(row)).toBe(true);
  });
});

describe('hasRowError', () => {
  test('false when the error div is hidden and empty', () => {
    expect(hasRowError(makeRow())).toBe(false);
  });

  test('true when the error div is visible with a message', () => {
    const row = makeRow();
    const err = row.querySelector('.message.error');
    err.style.display = '';
    err.textContent = 'There was a problem saving';
    expect(hasRowError(row)).toBe(true);
  });
});

describe('getRowSport', () => {
  test('reads the label-mapped value from an unconverted cell', () => {
    expect(getRowSport(makeRow('Mountain Bike Ride'))).toBe('MountainBikeRide');
  });

  test('reads the picker value from a converted cell', () => {
    const row = makeRow();
    const cell = row.querySelector('td.col-type');
    const picker = row.ownerDocument.createElement('select');
    picker.className = 'sss-picker';
    for (const value of ['Ride', 'Run']) {
      const option = row.ownerDocument.createElement('option');
      option.value = value;
      option.textContent = value;
      picker.append(option);
    }
    picker.value = 'Run';
    cell.replaceChildren(picker);
    expect(getRowSport(row)).toBe('Run');
  });
});
