import {test} from 'node:test'
import assert from 'node:assert/strict'
import {editorContextRows} from '../src/editor-context-model.mjs'
const actions=state=>editorContextRows(state).flatMap(group=>group.items.map(item=>item.id))
test('active table offers only available moves, transpose and chart',()=>{
  const ids=actions({format:true,table:{columnMoveLeft:false,columnMoveRight:true,transpose:true,chart:true}})
  assert.ok(ids.includes('table/column-move-right'))
  assert.ok(!ids.includes('table/column-move-left'))
  assert.ok(ids.includes('table/transpose'))
  assert.ok(ids.includes('table-chart'))
  assert.ok(!actions({format:true}).includes('table-chart'))
})
test('formula builder outside table and line highlighting in code only',()=>{
  assert.ok(actions({format:true}).includes('formula-builder'))
  assert.ok(!actions({format:true,table:{}}).includes('formula-builder'))
  assert.ok(actions({code:true}).includes('code-lines'))
  assert.ok(!actions({format:true}).includes('code-lines'))
})
