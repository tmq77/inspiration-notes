import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preparePortableExport} from '../src/portable-export-preflight.mjs'
const projects=[{id:'a',name:'同名'},{id:'b',name:'同名'}]
test('export prepares appearance and bookmarks for every selected project, by id',async()=>{
  const order=[]
  await preparePortableExport(['b','a'],projects,{
    appearance:async p=>order.push('appearance:'+p.id),
    bookmarks:async id=>order.push('bookmarks:'+id)
  })
  assert.deepEqual(order,['appearance:b','bookmarks:b','appearance:a','bookmarks:a'])
})
test('rejects stale registry and incomplete migration before the final ZIP request',async()=>{
  const order=[]
  await assert.rejects(preparePortableExport(['a','missing'],projects,{appearance:async p=>order.push(p.id)}),/已不存在/)
  assert.deepEqual(order,[])
  await assert.rejects(preparePortableExport(['a','b'],projects,{
    appearance:async p=>order.push(p.id),
    bookmarks:async()=>{throw new Error('书签冲突')}
  }),/同名.*书签冲突/)
  assert.deepEqual(order,['a'])
})
