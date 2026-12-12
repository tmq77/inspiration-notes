import { test } from 'node:test'
import assert from 'node:assert/strict'
import {quickOpenStatus,quickTextStatus,quickResultRows,quickSelection} from '../src/quick-open.mjs'

test('a refreshed search follows the relative path rather than the previous row number',()=>{
  const saved={project:'A',mode:'text',query:'雨',rel:'随记/今天.md',index:0,scrollTop:80}
  const items=[{rel:'日记/今天.md'},{rel:'随记/今天.md'}]
  assert.deepEqual(quickSelection(saved,'A','text','雨',items),{index:1,scrollTop:80})
  assert.deepEqual(quickSelection(saved,'A','text','雨',items.slice(0,1)),{index:-1,scrollTop:0})
})

test('clearing a search, changing its scope or switching projects cannot carry a selection over',()=>{
  const saved={project:'A',mode:'text',query:'雨',rel:'日记.md',scrollTop:80}
  const items=[{rel:'随记.md'},{rel:'日记.md'}]
  for(const [id,mode,query] of [['A','text',''],['A','files','雨'],['B','text','雨'],['A','text','风']]){
    assert.deepEqual(quickSelection(saved,id,mode,query,items),{index:0,scrollTop:0})
  }
})

test('quick open reserves its expanded rows through pending and empty searches only within the current session',()=>{
  let rows=quickResultRows(0,1)
  assert.equal(rows,2)
  rows=quickResultRows(rows,4)
  assert.equal(rows,4)
  assert.equal(quickResultRows(rows,0),4)
  assert.equal(quickResultRows(rows,1),4)
  assert.equal(quickResultRows(rows,80),6)
  assert.equal(quickResultRows(0,0),2)
})

test('quick open states the search scope and never hides incomplete coverage for zero hits',()=>{
  const empty={query:'会议',visible:0,total:0,truncated:false}
  assert.equal(quickOpenStatus(empty),'没有匹配的文件名或路径。')
  const incomplete=quickOpenStatus({...empty,truncated:true})
  assert.match(incomplete,/已扫描/)
  assert.match(incomplete,/索引不完整/)
  assert.match(quickOpenStatus({...empty,query:'',truncated:true}),/索引不完整/)
  assert.equal(quickOpenStatus({...empty,query:''}),'当前项目暂无 Markdown 笔记。')
})

test('quick open distinguishes its display limit from partial project indexing',()=>{
  const list={query:'周报',visible:80,total:130,truncated:false}
  assert.equal(quickOpenStatus(list),'显示 80 / 130 篇')
  assert.match(quickOpenStatus({...list,truncated:true}),/显示 80 \/ 130 篇.*索引不完整/)
  assert.equal(quickOpenStatus({...list,visible:3,total:3}),'显示 3 篇')
})

test('no text matches must still disclose skipped notes and a partial scan',()=>{
  const empty={items:[],total:0,scanned:38,skipped:0,truncated:false}
  assert.match(quickTextStatus(empty),/未找到.*已检索 38 篇/)
  const partial=quickTextStatus({...empty,skipped:2,truncated:true})
  assert.match(partial,/已检索 38 篇.*跳过 2 篇.*范围不完整/)
})

test('full-text results distinguish limited display from incomplete scanning',()=>{
  const page={items:[{rel:'日记.md'}],total:7,scanned:12,skipped:0,truncated:false}
  const status=quickTextStatus(page)
  assert.match(status,/显示 1 \/ 7 篇.*已检索 12 篇/)
  assert.doesNotMatch(status,/范围不完整|跳过/)
  assert.match(quickTextStatus({...page,total:1}),/找到 1 篇/)
})
