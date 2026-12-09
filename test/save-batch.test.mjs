import test from 'node:test'
import assert from 'node:assert/strict'
import { saveBatch } from '../src/save-batch.mjs'
test('batch continues after a conflict and reports the exact failed relative path',async()=>{
 const rows=['日记/今天.md','会议/今天.md','第三页.md'].map(rel=>({rel}))
 const calls=[]
 const result=await saveBatch(rows,async tab=>{
   calls.push(tab.rel)
   if(tab.rel.startsWith('会议'))throw Object.assign(new Error('被外部修改'),{code:'CONFLICT'})
 })
 assert.deepEqual(calls,rows.map(t=>t.rel))
 assert.deepEqual(result.saved,[rows[0],rows[2]])
 assert.deepEqual(result.failed,[{tab:rows[1],code:'CONFLICT',message:'被外部修改'}])
})
