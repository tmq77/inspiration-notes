import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as module from '../src/visual-sync-queue.mjs'
import {createExternalNoteRefresh} from '../src/external-note-refresh.mjs'

function setup(){
  let now=0,sequence=0,active={name:'original'},composing=false
  const jobs=new Map(),flushed=[]
  const q=module.createVisualSyncQueue({
    current:()=>active,blocked:()=>composing,write:record=>flushed.push(record.name),
    schedule:(fn,delay)=>{jobs.set(++sequence,{fn,at:now+delay});return sequence},
    cancel:id=>jobs.delete(id),now:()=>now,delay:100,maxDelay:400
  })
  function advance(time){
    const end=now+time
    while(true){
      const job=[...jobs].sort((a,b)=>a[1].at-b[1].at)[0]
      if(!job||job[1].at>end)break
      now=job[1].at;jobs.delete(job[0]);job[1].fn()
    }
    now=end
  }
  return {q,advance,flushed,setActive:record=>{active=record},setComposing:v=>{composing=v},get active(){return active}}
}
test('coalesces typing but services a continuous burst by the deadline',()=>{
  const f=setup()
  for(let i=0;i<5;i++){f.q.note(f.active);f.advance(79)}
  assert.deepEqual(f.flushed,[])
  f.advance(5)
  assert.deepEqual(f.flushed,['original'])
  f.advance(500)
  assert.equal(f.flushed.length,1)
})
test('synchronous flush wins and abandoned editor jobs cannot write the next tab',()=>{
  const f=setup()
  f.q.note(f.active)
  assert.equal(f.q.flush(),true)
  assert.deepEqual(f.flushed,['original'])
  f.q.note(f.active)
  f.setActive({name:'other'})
  f.advance(410)
  assert.deepEqual(f.flushed,['original'])
  f.q.note(f.active);f.advance(100)
  assert.deepEqual(f.flushed,['original','other'])
})
test('does not serialize temporary IME candidates; resumes after commit',()=>{
  const f=setup()
  f.setComposing(true);f.q.note(f.active)
  f.advance(500)
  assert.equal(f.q.flush(),false)
  assert.deepEqual(f.flushed,[])
  f.setComposing(false);f.q.resume();f.advance(101)
  assert.deepEqual(f.flushed,['original'])
})
test('after an in-flight disk read, pending local text is flushed before replacement',async()=>{
  let resolve
  const disk=new Promise(r=>resolve=r),tab={rel:'a.md',draft:{version:'base',dirty:false,text:'old'}}
  const live={},writes=[]
  const q=module.createVisualSyncQueue({current:()=>live,write:()=>{tab.draft.text=live.text;tab.draft.dirty=true}})
  const m=createExternalNoteRefresh({
    getScope:()=>({projectId:'p',tabs:[tab],active:tab}),read:()=>disk,syncActive:()=>q.flush(),
    onClean:()=>writes.push('clean'),onConflict:({kind})=>writes.push(kind)
  })
  const check=m.scan()
  live.text='已提交的拼音短语'
  q.note(live)
  resolve({rel:'a.md',version:'new',text:'external'})
  await check
  assert.deepEqual(writes,['changed'])
  assert.equal(tab.draft.text,live.text)
})

test('a failed conversion keeps its unsynced work until a successful retry',()=>{
  const record={},errors=[]
  let fails=true,current=record
  const queue=module.createVisualSyncQueue({
    current:()=>current,write:()=>{if(fails)throw Error('转换失败')},
    onError:(r,e)=>errors.push([r,e.message])
  })
  assert.equal(queue.flush(),false)
  assert.equal(queue.has(record),true)
  assert.deepEqual(errors,[[record,'转换失败']])
  fails=false
  queue.note(record)
  assert.equal(queue.flush(),true)
  assert.equal(queue.has(record),false)
  current=null
  assert.equal(queue.flush(),true,'source mode has nothing to convert')
})

test('editor session publishes only fully converted Markdown and can undo a failed edit',async()=>{
  const {createVisualSession}=await import('../src/visual-session.mjs')
  const before={},after={},draft={text:'原文',edit(text){this.text=text}}
  let doc=before,changes=0,raw='修改'
  const record={draft,syncedDoc:before,editor:{getMarkdown(){if(raw===null)throw Error('失败');return raw}}}
  const session=createVisualSession({current:()=>record,getDoc:()=>doc,onChange:()=>changes++})
  raw=null;doc=after
  assert.equal(session.flush(),false)
  assert.equal(record.syncedDoc,before)
  assert.equal(draft.text,'原文')
  assert.equal(session.failed(record),true)
  doc=before
  assert.equal(session.flush(),true)
  assert.equal(session.failed(record),false)
  assert.equal(changes,0)
  raw='新文字';doc=after
  assert.equal(session.flush(),true)
  assert.equal(draft.text,raw)
  assert.equal(changes,1)
})
