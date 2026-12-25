import {test} from 'node:test'
import assert from 'node:assert/strict'
import {localToday,validDate,shiftDay,shiftMonth,monthCells,weekday} from '../src/calendar-model.mjs'

test('date input respects leap centuries, keeps early years and excludes rolled dates',()=>{
  for(const date of ['0001-01-01','0099-12-31','2000-02-29','9999-12-31'])assert.ok(validDate(date))
  for(const date of ['','0000-01-01','2026-02-29','1900-02-29','2026-13-01','2026-04-31','2026-4-3','2026-04-03T00:00'])assert.ok(!validDate(date))
  assert.equal(localToday(new Date(2026,11,31,23,59)),'2026-12-31')
})
test('keyboard and month paging clamp month ends without changing the year range',()=>{
  assert.equal(shiftMonth('2024-01-31',1),'2024-02-29')
  assert.equal(shiftMonth('2024-02-29',12),'2025-02-28')
  assert.equal(shiftMonth('0100-01-31',-1),'0099-12-31')
  assert.equal(shiftDay('2026-12-31',1),'2027-01-01')
  assert.equal(shiftDay('0001-01-01',-1),null)
  assert.equal(shiftMonth('9999-12-31',1),null)
})
test('six Monday-first weeks include neighbouring days and leave out-of-range cells empty',()=>{
  const cells=monthCells('2026-12-25')
  assert.equal(cells.length,42)
  assert.equal(cells[0],'2026-11-30')
  assert.equal(weekday(cells[41]),6)
  assert.equal(cells[41],'2027-01-10')
  assert.equal(monthCells('9999-12-01')[41],null)
})
