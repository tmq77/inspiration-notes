import test from 'node:test'
import assert from 'node:assert/strict'
test('mode changes retain exact text without becoming dirty; changing a draft does',async()=>{
 const {Draft}=await import('../src/draft.mjs')
 const d=new Draft({text:'* a\n',version:'original'});d.setMode('split');d.setMode('visual')
 assert.equal(d.text,'* a\n');assert.equal(d.dirty,false)
 d.edit('* b\n');assert.equal(d.dirty,true)
 d.saved('* a different snap\n','next');assert.equal(d.dirty,true);assert.equal(d.version,'next')
})
