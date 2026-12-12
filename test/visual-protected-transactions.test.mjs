import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState} from '@milkdown/kit/prose/state'
import {trackProtectedBlocks,mapProtectedBlocks} from '../src/visual-protected-transactions.mjs'

const schema=new Schema({nodes:{
  doc:{content:'block+'},paragraph:{group:'block',content:'text*'},text:{group:'inline'},
  blockquote:{group:'block',content:'block+'},guard:{group:'block',atom:true,attrs:{key:{}}}
}})
const paragraph=text=>schema.node('paragraph',null,schema.text(text))
const node=key=>schema.node('guard',{key})
const start=()=>EditorState.create({doc:schema.node('doc',null,[paragraph('首段'),node('0'),paragraph('结束'),node('1')])})
test('typing around multiple protected blocks uses mapped positions',()=>{
  const s=start(),old=trackProtectedBlocks(s.doc,'guard')
  const tr=s.tr.insertText('新文字',1).insertText('！',7)
  assert.deepEqual(mapProtectedBlocks(tr,old,'guard'),trackProtectedBlocks(tr.doc,'guard'))
})
test('delete, change or duplicate an opaque node is rejected',()=>{
  const s=start(),old=trackProtectedBlocks(s.doc,'guard'),pos=old[0].pos
  assert.equal(mapProtectedBlocks(s.tr.delete(pos,pos+1),old,'guard'),null)
  assert.equal(mapProtectedBlocks(s.tr.setNodeMarkup(pos,undefined,{key:'bad'}),old,'guard'),null)
  assert.equal(mapProtectedBlocks(s.tr.insert(s.doc.content.size,node('0')),old,'guard'),null)
})

test('protected Markdown must remain at the top level even when a wrap preserves its key',()=>{
  const s=start(),old=trackProtectedBlocks(s.doc,'guard')
  const range=s.doc.resolve(0).blockRange(s.doc.resolve(s.doc.content.size))
  const tr=s.tr.wrap(range,[{type:schema.nodes.blockquote}])
  assert.equal(mapProtectedBlocks(tr,old,'guard'),null)
})
