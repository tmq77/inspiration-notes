import test from 'node:test'
import assert from 'node:assert/strict'
import {captureRefreshSelection,locateRefreshSelection} from '../src/external-note-refresh-view.mjs'
test('external refresh retains reversed selection only when context survives uniquely',()=>{
  const phrase=Array.from({length:150},(_,i)=>String.fromCharCode(0x4e00+i)).join('')
  const offset=67
  const text='old\n'+phrase
  const snapshots=captureRefreshSelection(text,offset+6,offset)
  const inserted='added entirely new lines\n'.repeat(4)
  assert.deepEqual(locateRefreshSelection(inserted+text,snapshots),
    {anchor:offset+6+inserted.length,head:offset+inserted.length})
  assert.equal(locateRefreshSelection(text+text,snapshots),null)
  assert.equal(locateRefreshSelection('改写后的段落',snapshots),null)
})
