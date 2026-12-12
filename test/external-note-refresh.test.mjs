import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { Draft } from '../src/draft.mjs'
import { Workspace } from '../src/workspace.cjs'
import { createExternalNoteRefresh } from '../src/external-note-refresh.mjs'
import { probeExternalNote,registerExternalNoteRefresh } from '../src/external-note-refresh.cjs'
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
const content=(rel,version='origin')=>({rel,version,text:'# 文档 '+version})
const note=(rel='a.md')=>({rel,draft:new Draft(content(rel))})
const err=code=>Object.assign(new Error(code),{code})
function trial(extra={}){
  const a=note(),b=note('b.md'),other=note('c.md')
  let scope={projectId:'p',active:a,tabs:[a,b,other]},time=0
  const files=new Map([a,b,other].map(t=>[t.rel,content(t.rel)]))
  const fingers=new Map(),reads=[],checks=[],events=[]
  const monitor=createExternalNoteRefresh({
    getScope:()=>scope,now:()=>time,
    probe:async(id,file)=>{checks.push([id,file]);return {fingerprint:fingers.get(file)??'same'}},
    read:async(id,file)=>{
      reads.push([id,file])
      const value=files.get(file)
      if(value instanceof Error)throw value
      return value
    },
    onClean:e=>{events.push(['clean',e.tab.rel,e.result.version,e.active]);e.tab.draft.edit(e.result.text);e.tab.draft.saved(e.result.text,e.result.version,e.result.identity)},
    onConflict:e=>events.push([e.kind,e.tab.rel,e.result?.version,e.active]),
    onAvailable:e=>events.push(['available',e.tab.rel,e.result?.version,e.active]),
    ...extra
  })
  return {a,b,other,files,fingers,reads,checks,events,monitor,setTime:x=>time=x,setScope:x=>scope=x}
}
test('metadata skips repeat content reads, with an eventual same-stat audit',async()=>{
  const t=trial()
  await t.monitor.scan();await t.monitor.scan()
  assert.deepEqual(t.reads,[['p','a.md'],['p','b.md'],['p','c.md']])
  assert.equal(t.events.length,0)
  const edit=content('a.md','disk');t.files.set('a.md',edit)
  await t.monitor.scan()
  assert.equal(t.a.draft.text,content('a.md').text)
  t.setTime(61000);await t.monitor.scan()
  assert.deepEqual(t.events,[['clean','a.md','disk',true]])
  assert.equal(t.a.draft.dirty,false)
  assert.equal(t.a.draft.version,'disk')
})
test('dirty resident draft remains unchanged, each disk version warns once, original restoration clears',async()=>{
  const t=trial()
  t.a.draft.edit('用户还未保存')
  t.files.set('a.md',content('a.md','one'))
  await t.monitor.scan();await t.monitor.scan()
  t.files.set('a.md',content('a.md','two'));t.fingers.set('a.md','updated')
  await t.monitor.scan()
  t.files.set('a.md',content('a.md'));t.fingers.set('a.md','restored')
  await t.monitor.scan()
  assert.deepEqual(t.events,[['changed','a.md','one',true],['changed','a.md','two',true],['available','a.md','origin',true]])
  assert.equal(t.a.draft.version,'origin')
  assert.equal(t.a.draft.text,'用户还未保存')
  assert.equal(t.a.draft.dirty,true)
})
test('discarding edits can pick up an already detected disk change without waiting for the audit',async()=>{
  const t=trial()
  t.a.draft.edit('stroke')
  t.files.set('a.md',content('a.md','external'))
  await t.monitor.scan()
  t.a.draft.edit(t.a.draft.base)
  await t.monitor.scan()
  assert.deepEqual(t.events,[['changed','a.md','external',true],['clean','a.md','external',true],['available','a.md','external',true]])
})
test('renamed or missing notes do not resolve to a different file reusing the old pathname',async()=>{
  const t=trial()
  t.files.set('a.md',err('ENOENT'))
  await t.monitor.scan()
  t.files.set('a.md',content('a.md','different'));t.fingers.set('a.md','another-inode')
  await t.monitor.scan();await t.monitor.scan()
  assert.deepEqual(t.events,[['missing','a.md',undefined,true],['replaced','a.md','different',true]])
  assert.equal(t.a.draft.text,content('a.md').text)
  const caseRename=trial()
  caseRename.files.set('a.md',content('A.md','new-case'))
  await caseRename.monitor.scan()
  assert.deepEqual(caseRename.events,[['missing','a.md',undefined,true]])
})
test('a same-byte file at a disappeared path remains a collision, not permission to write',async()=>{
  const t=trial()
  t.files.set('a.md',err('ENOENT'));await t.monitor.scan()
  t.files.set('a.md',content('a.md'));t.fingers.set('a.md','new-file-with-equal-bytes');await t.monitor.scan()
  assert.deepEqual(t.events,[['missing','a.md',undefined,true],['replaced','a.md','origin',true]])
})
test('a same-byte replacement between two probes conflicts with pending edits, while a clean tab can rebind',async()=>{
  const t=trial()
  t.a.draft.identity='before'
  t.a.draft.edit('local')
  t.files.set('a.md',{...content('a.md'),identity:'after'})
  await t.monitor.scan()
  assert.deepEqual(t.events,[['replaced','a.md','origin',true]])
  assert.equal(t.a.draft.text,'local')
  t.a.draft.edit(t.a.draft.base)
  await t.monitor.scan()
  assert.equal(t.events[1][0],'clean')
  assert.equal(t.a.draft.identity,'after')
  assert.equal(t.events[2][0],'available')
})
test('a failed active sync leaves the disk update unconsumed until the editor is ready',async()=>{
  let ready=false
  const t=trial({syncActive:()=>ready})
  t.files.set('a.md',content('a.md','disk'))
  await t.monitor.scan()
  assert.deepEqual(t.events,[])
  ready=true
  await t.monitor.scan()
  assert.deepEqual(t.events,[['clean','a.md','disk',true]])
})
test('an in-flight read cannot replace a freshly saved file with an identical hash',async()=>{
  const gate=defer(),started=defer()
  const t=trial({read:async()=>{started.resolve();return gate.promise}})
  t.setScope({projectId:'p',active:t.a,tabs:[t.a]})
  t.a.draft.identity='before'
  const pending=t.monitor.scan()
  await started.promise
  t.a.draft.identity='after'
  gate.resolve(content('a.md','stale'))
  await pending
  assert.deepEqual(t.events,[])
})
test('in-flight disk read cannot replace a just-saved draft or a switched project',async()=>{
  const gate=defer(),started=defer()
  const t=trial({read:async()=>{started.resolve();return gate.promise}})
  t.setScope({projectId:'p',active:t.a,tabs:[t.a]})
  const pending=t.monitor.scan()
  await started.promise
  t.a.draft.edit('saved locally');t.a.draft.saved(t.a.draft.text,'local-save')
  gate.resolve(content('a.md','stale'));await pending
  assert.deepEqual(t.events,[])
  assert.equal(t.a.draft.text,'saved locally')
  const flip=defer(),isReading=defer(),s=trial({read:async()=>{isReading.resolve();return flip.promise}})
  s.setScope({projectId:'p',active:s.a,tabs:[s.a]})
  const scan=s.monitor.scan();await isReading.promise
  s.setScope({projectId:'other',active:s.a,tabs:[s.a]});flip.resolve(content('a.md','other'));await scan
  assert.deepEqual(s.events,[])
})
test('syncing editor before applying external changes protects a not-yet-propagated keystroke',async()=>{
  let sync
  const t=trial({syncActive:()=>sync?.()})
  t.setScope({projectId:'p',active:t.a,tabs:[t.a]})
  sync=()=>t.a.draft.edit('stroke')
  t.files.set('a.md',content('a.md','external'))
  await t.monitor.scan()
  assert.deepEqual(t.events,[['changed','a.md','external',true]])
  assert.equal(t.a.draft.text,'stroke')
})
test('metadata IPC is note-only, project-contained and detects real disk replacements',async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'external-refresh-'))
  try{
    const root=path.join(temp,'project');await fs.mkdir(root)
    const a=path.join(root,'a.md'),txt=path.join(root,'a.txt')
    await fs.writeFile(a,'one');await fs.writeFile(txt,'no')
    const ws=new Workspace(path.join(temp,'proj.json'));const p=await ws.add(root)
    const channels=new Map();registerExternalNoteRefresh((name,fn)=>channels.set(name,fn),{workspace:ws})
    const probe=channels.get('externalNoteProbe')
    const initial=await probeExternalNote(ws,p.id,'a.md')
    assert.deepEqual(await probe(p.id,'a.md'),initial)
    const originalStat=await fs.stat(a)
    await fs.writeFile(path.join(root,'replacement.tmp'),'two')
    await fs.utimes(path.join(root,'replacement.tmp'),originalStat.atime,originalStat.mtime)
    await fs.rename(path.join(root,'replacement.tmp'),a)
    assert.notDeepEqual(await probe(p.id,'a.md'),initial)
    for(const [id,file] of [[p.id,'a.txt'],[p.id,'../a.md'],['other','a.md']]){
      await assert.rejects(probe(id,file),{code:'INVALID'})
    }
    if(process.platform!=='win32'){
      await fs.symlink(a,path.join(root,'alias.md'))
      await assert.rejects(probe(p.id,'alias.md'),{code:'INVALID'})
    }
    await fs.unlink(a)
    await assert.rejects(probe(p.id,'a.md'),{code:'ENOENT'})
  }finally{await fs.rm(temp,{force:true,recursive:true})}
})
