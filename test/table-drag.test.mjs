import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState} from '@milkdown/kit/prose/state'
import {CellSelection,selectedRect,tableNodes,TableMap} from '@milkdown/kit/prose/tables'
import {history,undo} from '@milkdown/kit/prose/history'
import * as tools from '../src/visual-table-tools.mjs'

const schema=new Schema({nodes:{doc:{content:'block+'},paragraph:{group:'block',content:'text*'},text:{},...tableNodes({tableGroup:'block',cellContent:'paragraph',cellAttributes:{alignment:{default:null}}})},marks:{strong:{}}})
function fixture(){
  const cell=(type,s,alignment)=>schema.node(type,{alignment},[schema.node('paragraph',null,[schema.text(s,s==='A'?[schema.mark('strong')]:[])])])
  const row=(type,labels)=>schema.node('table_row',null,labels.map((s,i)=>cell(type,s,['left','right','center'][i])))
  const table=schema.node('table',null,[row('table_header',['One','Two','Three']),row('table_cell',['A','B','C']),row('table_cell',['D','E','F'])])
  let state=EditorState.create({doc:schema.node('doc',null,[table,schema.node('paragraph',null,schema.text('after'))]),plugins:[history()]})
  const view={get state(){return state},editable:true,dispatch(tr){state=state.apply(tr)}}
  const labels=()=>Array.from({length:view.state.doc.firstChild.childCount},(_,i)=>view.state.doc.firstChild.child(i).textContent)
  return {view,table,labels}
}
test('moves a full column including aligned header and formatted cell; a single undo restores all',()=>{
  const {view,table,labels}=fixture()
  assert.equal(tools.moveVisualTable(view,0,table,'column',0,2),true)
  assert.deepEqual(labels(),['TwoThreeOne','BCA','EFD'])
  const moved=view.state.doc.firstChild
  assert.equal(moved.child(0).child(2).attrs.alignment,'left')
  assert.equal(moved.child(1).child(2).firstChild.firstChild.marks[0].type.name,'strong')
  assert.equal(view.state.doc.lastChild.textContent,'after')
  assert.equal(undo(view.state,view.dispatch),true)
  assert.ok(view.state.doc.firstChild.eq(table))
})
test('body rows move but cannot displace the first row; stale nodes cannot mutate the note',()=>{
  const {view,table,labels}=fixture()
  for(const [axis,a,b] of [['row',0,1],['row',1,0],['row',1,3],['column',1,1],['other',1,2]])assert.equal(tools.moveVisualTable(view,0,table,axis,a,b),false)
  assert.equal(tools.moveVisualTable(view,0,table,'row',1,2),true)
  assert.deepEqual(labels(),['OneTwoThree','DEF','ABC'])
  assert.equal(tools.moveVisualTable(view,0,table,'row',2,1),false)
})
test('inserting after a body cell targets the new column on that row and undo restores the table',()=>{
  const {view,table}=fixture()
  const map=TableMap.get(table)
  view.dispatch(view.state.tr.setSelection(CellSelection.create(view.state.doc,1+map.map[5])))
  assert.equal(tools.addVisualColumn(view),true)
  const {left,top}=selectedRect(view.state)
  assert.deepEqual([left,top],[3,1])
  assert.ok(view.state.selection.$cursor)
  assert.equal(view.state.selection.$cursor.parent.textContent,'')
  assert.equal(undo(view.state,view.dispatch),true)
  assert.ok(view.state.doc.firstChild.eq(table))
})
