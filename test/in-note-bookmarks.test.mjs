import assert from 'node:assert/strict'
import {test} from 'node:test'
import {bookmarkAnchor,resolveBookmark,createBookmarkStore,visualTextMap,rawOffsetForBlock,visualPositionForRaw} from '../src/in-note-bookmarks-model.mjs'

test('anchors resolve an arbitrary UTF-16 caret and relocate after insertions away from the anchor',()=>{
  const a='Preface\n'+('另起一行'.repeat(18))+'\n今天看见 🌙，记一下。\n'+('然后回家'.repeat(20))+'\n'
  const at=a.indexOf('，')
  const mark=bookmarkAnchor(a,at)
  assert.equal(resolveBookmark(mark,a),at)
  assert.equal(resolveBookmark(mark,'新前言\n'+a),at+4)
  assert.equal(resolveBookmark(mark,a.replace('🌙','🌤')),null)
})

test('never guess the nearest occurrence, including initially ambiguous anchors that become unique',()=>{
  const block='a'.repeat(80)+'!'+ 'b'.repeat(80)
  const mark=bookmarkAnchor(block,80)
  assert.equal(resolveBookmark(mark,block+block),null)
  const duplicate=bookmarkAnchor(block+block,80+block.length)
  assert.equal(resolveBookmark(duplicate,block+block),80+block.length)
  assert.equal(resolveBookmark(duplicate,block),null)
  assert.equal(resolveBookmark(bookmarkAnchor('',0),'new'),null)
})

test('persist independently; remap only matching project subtree and preserve case-sensitive note identity',()=>{
  const memory=new Map()
  const storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)}
  const first=createBookmarkStore(storage),anchor=bookmarkAnchor('寻找',1)
  const a=first.add('alpha','Notes/Today.md','今天','visual',anchor)
  first.add('alpha','Notes/Today.md','第二个','split',anchor)
  first.add('alpha','Notes/case.md','小写','split',anchor)
  first.add('alpha','Notes/Case.md','大写','split',anchor)
  first.add('beta','Notes/Today.md','不同项目','split',anchor)
  first.add('alpha','Notes-old/Today.md','不同目录','split',anchor)
  first.remap('alpha','Notes','Moved')
  const reloaded=createBookmarkStore(storage)
  assert.deepEqual(reloaded.list('alpha','Moved/Today.md').map(x=>x.name),['今天','第二个'])
  assert.equal(reloaded.list('alpha','Moved/case.md')[0].name,'小写')
  assert.equal(reloaded.list('alpha','Moved/Case.md')[0].name,'大写')
  assert.equal(reloaded.list('beta','Notes/Today.md').length,1)
  assert.equal(reloaded.list('alpha','Notes-old/Today.md').length,1)
  assert.equal(reloaded.list('alpha','Notes/Today.md').length,0)
  reloaded.remove('alpha','Moved/Today.md',a.id)
  assert.equal(reloaded.list('alpha','Moved/Today.md').length,1)
  reloaded.remap('alpha','Moved',null)
  assert.equal(reloaded.list('alpha','Moved/Today.md').length,0)
})

test('mode bridge maps plain unique blocks without guessing around syntax or repeated text',()=>{
  const block=(content)=>({isTextblock:true,content:{size:content.length},forEach:fn=>fn({isText:true,text:content},0)})
  const doc={descendants:fn=>{fn(block('Heading'),0);fn(block('Plain 😀 note'),10);fn(block('Rich text'),29)}}
  const map=visualTextMap(doc), raw='# Heading\n\nPlain 😀 note\n\nRich **text**'
  assert.equal(map.text,'Heading\nPlain 😀 note\nRich text')
  const cursor=raw.indexOf('😀')+2
  assert.equal(visualPositionForRaw(raw,cursor,map),19)
  assert.equal(rawOffsetForBlock(raw,map.blocks[1],19),cursor)
  assert.equal(visualPositionForRaw(raw,raw.indexOf('text'),map),null)
  assert.equal(rawOffsetForBlock(raw+'\nPlain 😀 note',map.blocks[1],19),null)
})

test('legacy bookmarks are merged by ID, preserved on failure, and cleared only after confirmed write',async()=>{
  const {createPortableBookmarkAccess}=await import('../src/in-note-bookmarks-model.mjs')
  const slots=new Map(),storage={getItem:k=>slots.get(k),setItem:(k,v)=>slots.set(k,v)}
  const legacy=createBookmarkStore(storage),anchor=bookmarkAnchor('例子',1)
  legacy.add('p','a.md','旧书签','split',anchor)
  const old=legacy.list('p','a.md')[0]
  legacy.add('q','a.md','其他项目','split',anchor)
  let state={version:null,marks:[]}
  let outage=true,replaceCount=0
  const access=createPortableBookmarkAccess(storage,async(method,project,file,expected,marks)=>{
    assert.equal(project,'p');assert.equal(file,'a.md')
    if(method==='bookmarkRead')return state
    assert.equal(expected,state.version)
    if(outage)throw new Error('write did not complete')
    replaceCount++
    return state={version:'new',marks:marks.slice()}
  })
  await assert.rejects(access.ensurePortable('p'),/a\.md/)
  assert.equal(legacy.list('p','a.md').length,1)
  outage=false
  assert.deepEqual((await access.load('p','a.md')).marks,[old])
  await access.ensurePortable('p')
  assert.equal(legacy.list('p','a.md').length,0)
  assert.equal(legacy.list('q','a.md').length,1)
  legacy.add('p','a.md','不同记录','split',anchor)
  const added=legacy.list('p','a.md')[0]
  state={version:'already committed',marks:[old,added]}
  await access.ensurePortable('p')
  assert.equal(replaceCount,1)
  assert.deepEqual(state.marks,[old,added])
})
