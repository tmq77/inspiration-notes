import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createProjectIdentities} from '../src/project-identity-model.mjs'
const storage=()=>{const values=new Map;return {getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}}
test('project color, icon, and pins persist independently across restart',()=>{
  const disk=storage(),a=createProjectIdentities(disk)
  assert.deepEqual(a.get('A'),{color:'',glyph:'',pins:[]})
  assert.equal(a.set('A',{color:'#50ab66',glyph:'spark'}),true)
  assert.equal(a.set('B',{color:'#6D5297',glyph:'book'}),true)
  assert.equal(a.toggle('A','inbox/a.md'),'pinned')
  assert.equal(a.toggle('B','other/a.md'),'pinned')
  const b=createProjectIdentities(disk)
  assert.deepEqual(b.get('A'),{color:'#50AB66',glyph:'spark',pins:['inbox/a.md']})
  assert.deepEqual(b.get('B'),{color:'#6D5297',glyph:'book',pins:['other/a.md']})
  assert.equal(b.set('A',{color:'',glyph:''}),true)
  assert.equal(b.has('A','inbox/a.md'),true)
})
test('rejects unsafe paths and styles, and treats prototype-like ids as data',()=>{
  const a=createProjectIdentities(storage())
  for(const value of ['../a.md','inbox/../a.md','/abs.md','C:/foo.md','notes\\foo.md','a.png','test//b.md'])
    assert.equal(a.toggle('x',value),'invalid',value)
  assert.equal(a.set('x',{color:'var(--bad)',glyph:'spark'}),false)
  assert.equal(a.set('x',{color:'#112233',glyph:'toString'}),false)
  assert.equal(a.toggle('__proto__','valid.md'),'pinned')
  assert.equal(a.has('__proto__','valid.md'),true)
})
test('relocating a folder preserves genuinely nested pins and deduplicates resulting paths',()=>{
  const a=createProjectIdentities(storage())
  for(const file of ['old/one.md','old/nested/two.md','other/old/x.md','older/three.md','new/one.md'])
    a.toggle('A',file)
  a.toggle('B','old/one.md')
  a.remap('A','old','new')
  assert.deepEqual(a.get('A').pins,['new/one.md','new/nested/two.md','other/old/x.md','older/three.md'])
  assert.deepEqual(a.get('B').pins,['old/one.md'])
  assert.equal(a.toggle('A','new/one.md'),'removed')
})
