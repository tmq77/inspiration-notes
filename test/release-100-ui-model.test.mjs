import test from 'node:test'
import assert from 'node:assert/strict'
import {compareMarkdownLines, allowOnboarding} from '../src/release-100-model.mjs'
test('comparison highlights just changed lines after an insertion',()=>{
  assert.deepEqual(compareMarkdownLines('a\nold\nz','a\nnew\nextra\nz'),{
    disk:[false,true,false],mine:[false,true,true,false]
  })
})
test('comparison stays bounded on large notes and preserves shared ends',()=>{
  const old='same\n'+'old\n'.repeat(20000)+'last'
  const mine='same\n'+'new\n'.repeat(20000)+'last'
  const result=compareMarkdownLines(old,mine)
  assert.equal(result.disk.length,20002)
  assert.equal(result.disk[0],false)
  assert.equal(result.disk[1024],true)
  assert.equal(result.mine.at(-1),false)
})
test('first-run wizard does not interrupt already registered projects or an OS file launch',()=>{
  assert.equal(allowOnboarding({projects:[],launched:false}),true)
  assert.equal(allowOnboarding({projects:[{}],launched:false}),false)
  assert.equal(allowOnboarding({projects:[],launched:true}),false)
})
