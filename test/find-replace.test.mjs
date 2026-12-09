import test from 'node:test'
import assert from 'node:assert/strict'
import {Schema} from '@milkdown/kit/prose/model'
const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'text*'},text:{}},marks:{strong:{}}})
import {findRanges} from '../src/navigation-model.mjs'
import {literalChanges,uniformMarks,confirmationMatches} from '../src/find-replace-model.mjs'

test('literal source replaces each original range once and never expands $ markers',()=>{
 const source='点. 点x 点.', q='点.'
 const hits=findRanges(source,q).ranges
 const rows=literalChanges(source.length,hits,'$&.*')
 let result=source
 for(const {from,to,insert} of rows.toReversed())result=result.slice(0,from)+insert+result.slice(to)
 assert.equal(result,'$&.* 点x $&.*')
 assert.throws(()=>literalChanges(source.length,[{from:1,to:3},{from:2,to:5}],'a'))
})
test('rich replacement refuses to flatten mixed marks and preserves uniform formatting',()=>{
 const strong=schema.marks.strong.create()
 const p=schema.node('paragraph',null,[schema.text('强调',[strong]),schema.text('普通')])
 const doc=schema.node('doc',null,[p])
 assert.deepEqual(uniformMarks(doc,{from:1,to:3}),[strong])
 assert.deepEqual(uniformMarks(doc,{from:3,to:5}),[])
 assert.equal(uniformMarks(doc,{from:2,to:4}),null)
})
test('bulk confirmation expires when document, match count, query or replacement changes',()=>{
 const record={},doc={}
 const offer={record,doc,query:'x',replacement:'Y',count:2}
 assert.equal(confirmationMatches(offer,{...offer}),true)
 for(const [key,value] of [['record',{}],['doc',{}],['query','Y'],['replacement','x'],['count',1]])
   assert.equal(confirmationMatches(offer,{...offer,[key]:value}),false)
})
