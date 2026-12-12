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

test('native exit can keep recovery drafts or explicitly discard only the closing records',async()=>{
 const records=[{project:'a',rel:'日记/今天.md'}]
 const answer=response=>async options=>{assert.deepEqual(options.buttons,['返回编辑','保留草稿并退出','放弃并退出']);return {response}}
 let called=null
 const state=()=>({blocked:false,dirty:['今天.md'],backupReady:true,records})
 const discard=async r=>{called=r;return true}
 assert.equal(await closeDecision(state,answer(1),discard),true)
 assert.equal(called,null)
 assert.equal(await closeDecision(state,answer(2),discard),true)
 assert.deepEqual(called,records)
})

test('conversion failure explains recovery instead of asking the writer to wait',async()=>{
 const state={blocked:true,reason:'conversion',dirty:[]}
 const result=await closeDecision(async()=>state,async(options,dialog)=>{
   assert.equal(dialog.kind,'conversion')
   assert.deepEqual(dialog.actions,['back'])
   assert.match(options.message,/转换失败/)
   return {response:0}
 })
 assert.equal(result,false)
})

test('an unconfirmed quick draft offers recovery without a discard choice',async()=>{
 const result=await closeDecision(async()=>({blocked:true,reason:'jot',dirty:[]}),async(options,dialog)=>{
   assert.equal(dialog.kind,'jot')
   assert.deepEqual(dialog.actions,['back'])
   assert.match(options.message,/随手记/)
   return {response:0}
 })
 assert.equal(result,false)
})
