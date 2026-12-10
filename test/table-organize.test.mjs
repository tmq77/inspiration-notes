import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import * as table from '../src/editor-context-table.mjs'

const fixture='| **Name** | Value | Kind |\n| :--- | ---: | :---: |\n| A \\| B | 42 | `raw` |\n| Gamma | 18 | *text* |'
function context(input,needle){
  return table.sourceTableContext(EditorState.create({doc:input,selection:{anchor:input.indexOf(needle)}}))
}
test('column moves permute the entire column, including Markdown escapes and alignment',()=>{
  const result=table.sourceTableAction(context(fixture,'42'),'column-move-left')
  assert.equal(result?.insert,'| Value | **Name** | Kind |\n| ---: | :--- | :---: |\n| 42 | A \\| B | `raw` |\n| 18 | Gamma | *text* |')
  assert.equal(result?.insert[result.anchor],' ')
  assert.equal(result?.insert.slice(result.anchor+1,result.anchor+3),'42')
  assert.equal(table.sourceTableAction(context(result.insert,'42'),'column-move-right')?.insert,fixture)
  assert.equal(table.sourceTableAction(context(fixture,'A \\| B'),'column-move-left'),null)
  assert.equal(table.sourceTableAction(context(fixture,'raw'),'column-move-right'),null)
})
test('transpose swaps rows and columns with the former first column promoted to header, resetting obsolete alignment',()=>{
  const result=table.sourceTableAction(context(fixture,'42'),'transpose')
  assert.equal(result?.insert,'| **Name** | A \\| B | Gamma |\n| --- | --- | --- |\n| Value | 42 | 18 |\n| Kind | `raw` | *text* |')
  const oneCol='| Label |\n| --- |\n| Sample |'
  assert.equal(table.sourceTableContext(EditorState.create({doc:oneCol})).transpose,false)
  assert.equal(table.sourceTableAction(context(oneCol,'Sample'),'transpose'),null)
})
test('chart reads the active table as plain labels, ignoring formatting and preserving escaped pipes',()=>{
  const other='| Unrelated | False |\n| --- | --- |\n| other | 777 |'
  const doc=other+'\n\n'+fixture
  const state=EditorState.create({doc,selection:{anchor:doc.indexOf('42')}})
  const values=table.sourceTableValues?.(table.sourceTableContext(state))
  assert.deepEqual(values,{headers:['Name','Value','Kind'],rows:[['A | B','42','raw'],['Gamma','18','text']]})
})
test('valid GFM tables with no outer bars still permit organizing a column',()=>{
  const source='Kind | Value\n--- | ---:\nA | 2\nB | 4'
  const result=table.sourceTableAction(context(source,'2'),'column-move-left')
  assert.equal(result?.insert,'| Value | Kind |\n| ---: | --- |\n| 2 | A |\n| 4 | B |')
})
