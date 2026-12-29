import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createNoteList,markerOffset,tabScrollDelta} from '../src/note-list.mjs'

test('switching selection reuses rows, and a new project or different row type drops stale handlers',()=>{
  let paints=0
  const host={replaceChildren(...rows){this.children=rows;paints++}}
  const file={rel:'草稿.md',type:'file'},dir={rel:'手记',type:'dir'}
  const build=entry=>({entry})
  let active
  const list=createNoteList(host,{
    key:e=>e.rel,variant:e=>e.type,build,update:(row,e)=>{row.active=e.rel===active}
  })
  function refresh(scope,entries,selected){
    active=selected
    list.render(scope,entries)
  }
  refresh('a',[dir,file],file.rel)
  const [folder,first]=host.children
  refresh('a',[dir,{...file}],'')
  assert.equal(paints,1)
  assert.equal(first.active,false)
  refresh('a',[file,{...dir,type:'file'}],file.rel)
  assert.equal(host.children[0],first)
  assert.notEqual(host.children[1],folder)
  refresh('b',[file],file.rel)
  assert.notEqual(host.children[0],first)
  assert.equal(host.children.length,1)
  assert.equal(paints,3)
})

test('a selection marker stays local and never flies in from a distant row',()=>{
  assert.equal(markerOffset(88,118,32),-30)
  assert.equal(markerOffset(511,70,32),32)
  assert.equal(markerOffset(30,30,32),0)
  assert.equal(markerOffset(0,900,48),-48)
})

test('revealing a page tab includes both curved corners at fractional zoom',()=>{
  const strip={left:100,right:300}
  assert.equal(tabScrollDelta({left:106,right:294},strip,6),0)
  assert.equal(tabScrollDelta({left:105.8,right:220},strip,6),-1)
  assert.equal(tabScrollDelta({left:161,right:303.1},strip,6),10)
  // In a narrow strip the label and close button take priority over the curves.
  assert.equal(tabScrollDelta({left:100,right:300},strip,6),0)
  assert.equal(tabScrollDelta({left:110,right:310},strip,6),10)
})
