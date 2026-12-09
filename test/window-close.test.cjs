const test=require('node:test')
const assert=require('node:assert/strict')
const {closeDecision}=require('../src/window-close.cjs')

test('a clean active note still lists dirty background files and cancel stays open',async()=>{
 let prompt
 const close=await closeDecision(async()=>({blocked:false,dirty:['D:\\笔记\\日记\\今天.md']}),async d=>{prompt=d;return {response:0}})
 assert.match(prompt.detail,/日记\\今天.md/)
 assert.equal(close,false)
})
test('successful clean or explicitly confirmed close can proceed',async()=>{
 assert.equal(await closeDecision(async()=>({blocked:false,dirty:[]}),async()=>assert.fail('unexpected dialog')),true)
 assert.equal(await closeDecision(async()=>({blocked:false,dirty:['A']}),async()=>({response:1})),true)
})
test('a pending save or missing renderer reply never bypasses the close guard',async()=>{
 for(const state of [{blocked:true,dirty:['A']},null]){
   const close=await closeDecision(async()=>state,async dialog=>{assert.equal(dialog.buttons.length,1);return {response:0}})
   assert.equal(close,false)
 }
})
