import {test} from 'node:test'
import assert from 'node:assert/strict'
import {QuickDraftSession,suggestNoteName} from '../src/quick-draft-session.mjs'

import {recentNotes} from '../src/empty-editor.mjs'

test('captures are serialized and close waits for edits made during a write',async()=>{
  let release
  const calls=[]
  const session=new QuickDraftSession(async data=>{
    calls.push({...data})
    if(calls.length===1)await new Promise(done=>{release=done})
    return {...data,version:String(calls.length)}
  })
  await session.flush()
  assert.equal(calls.length,0)
  session.edit('山')
  const first=session.flush()
  session.edit('山在窗外')
  const closing=session.flush()
  release()
  await Promise.all([first,closing])
  assert.equal(calls[0].version,null)
  assert.equal(calls.length,2)
  assert.equal(calls[1].id,calls[0].id)
  assert.equal(calls[1].version,'1')
  assert.equal(calls[1].text,'山在窗外')
  assert.equal(session.dirty,false)
  assert.equal(session.record.version,'2')
})

test('failed writes remain retryable, clearing a saved entry is a real edit',async()=>{
  let attempts=0
  const row={id:'1',text:'已有的句子',version:'abc'}
  const session=new QuickDraftSession(async data=>{
    if(!attempts++)throw Error('磁盘空间不足')
    return {...data,version:'ok'}
  },row)
  session.edit('')
  await assert.rejects(session.flush(),/磁盘/)
  assert.ok(session.dirty)
  assert.equal(session.record,row)
  await session.flush()
  assert.equal(session.record.text,'')
  assert.equal(session.record.version,'ok')
})

test('undoing an edit before its pending save returns publishes the undo too',async()=>{
  const writes=[]
  const s=new QuickDraftSession(async value=>{
    writes.push(value.text)
    return {...value,version:String(writes.length)}
  },{id:'1',version:'0',text:'原句'})
  s.edit('输入')
  const pending=s.flush()
  s.edit('原句')
  await pending
  assert.deepEqual(writes,['输入','原句'])
})

test('filename suggestions are editable, portable, short and drawn from the first meaningful line',()=>{
  assert.equal(suggestNoteName('\n # 海/风：回来? \n下文'),'海 风：回来')
  assert.equal(suggestNoteName('...'),'随手记')
  assert.equal(suggestNoteName('CON.md'),'随手记')
  assert.equal(suggestNoteName('夜雨.MD'),'夜雨')
  assert.equal(suggestNoteName('🪐'.repeat(90)),'🪐'.repeat(36))
})

test('empty project page exposes at most three recent paths and excludes missing notes',async()=>{
  const notes=await recentNotes(['a.md','gone.md','b.md','c.md','d.md'],async rel=>{
    if(rel==='gone.md')throw Error('missing')
  })
  assert.deepEqual(notes,['a.md','b.md','c.md'])
})
