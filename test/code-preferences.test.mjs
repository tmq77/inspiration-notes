import test from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import {indentUnit} from '@codemirror/language'
import {javascript} from '@codemirror/lang-javascript'
import {Schema} from '@milkdown/kit/prose/model'
import {EditorState as ProseState,TextSelection} from '@milkdown/kit/prose/state'
import {normalizeCodePreferences,readCodePreferences,writeCodePreferences,codePreferenceKey,codeExtensions,codeTabBinding,defaultCodeBlockPosition,appendDefaultCodeFence} from '../src/code-preferences.mjs'

test('code preferences normalize enums and booleans and save independently of other settings',()=>{
  assert.deepEqual(normalizeCodePreferences({lineNumbers:false,wrap:true,autoAdjustIndent:true,indentSize:4,defaultLanguage:'Python'}),
    {lineNumbers:false,wrap:true,autoAdjustIndent:true,indentSize:4,defaultLanguage:'python'})
  assert.deepEqual(normalizeCodePreferences({lineNumbers:'false',wrap:'true',indentSize:9,defaultLanguage:'latex'}),
    {lineNumbers:true,wrap:false,autoAdjustIndent:false,indentSize:2,defaultLanguage:''})
  const map=new Map([['inspiration.layout.v1','keep']]),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}
  writeCodePreferences(storage,{indentSize:8,defaultLanguage:'javascript'})
  assert.deepEqual(readCodePreferences(storage),{lineNumbers:true,wrap:false,autoAdjustIndent:false,indentSize:8,defaultLanguage:'javascript'})
  assert.equal(map.get('inspiration.layout.v1'),'keep')
  map.set(codePreferenceKey,'{oops')
  assert.deepEqual(readCodePreferences(storage),normalizeCodePreferences())
})

function apply(binding,state,which='run'){
  binding[which]({state,dispatch(tr){state=tr.state}})
  return state
}
test('nested CodeMirror uses selected indent width and ordinary Tab and Shift+Tab remain reversible',()=>{
  const prefs={indentSize:4},ext=codeExtensions(prefs)
  let state=EditorState.create({doc:'let x = 1\n  next()',selection:{anchor:0,head:17},extensions:ext})
  assert.equal(state.facet(indentUnit),'    ')
  assert.equal(state.tabSize,4)
  state=apply(codeTabBinding(prefs),state)
  assert.equal(state.doc.toString(),'    let x = 1\n      next()')
  state=apply(codeTabBinding(prefs),state,'shift')
  assert.equal(state.doc.toString(),'let x = 1\n  next()')
})

test('when enabled Shift+Tab reindents selected JavaScript using syntax rather than simply unindenting',()=>{
  const code='function demo() {\nconst x = 1;\n}',
    p={autoAdjustIndent:true,indentSize:4}
  const state=EditorState.create({doc:code,selection:{anchor:0,head:code.length},extensions:[javascript(),codeExtensions(p)]})
  assert.equal(apply(codeTabBinding(p),state,'shift').doc.toString(),'function demo() {\n    const x = 1;\n}')
  let cursor=EditorState.create({doc:'    x',selection:{anchor:5},extensions:codeExtensions(p)})
  assert.equal(apply(codeTabBinding(p),cursor,'shift').doc.toString(),'x','no selection uses ordinary Shift+Tab')
})

const schema=new Schema({nodes:{
  doc:{content:'block+'},paragraph:{group:'block',content:'text*'},
  code_block:{group:'block',content:'text*',code:true,attrs:{language:{default:''}}},
  text:{}
}})
const make=type=>ProseState.create({doc:schema.node('doc',null,[schema.node(type)])})
test('default language candidate is only a new untagged code block and excludes pasted or existing code',()=>{
  const previous=make('paragraph')
  const convert=attrs=>previous.tr.setBlockType(1,1,schema.nodes.code_block,attrs)
  const newBlock=convert()
  assert.equal(defaultCodeBlockPosition([newBlock],previous,previous.apply(newBlock)),0)
  const explicit=convert({language:'python'})
  assert.equal(defaultCodeBlockPosition([explicit],previous,previous.apply(explicit)),null)
  const pasted=convert().setMeta('paste',true)
  assert.equal(defaultCodeBlockPosition([pasted],previous,previous.apply(pasted)),null)
  const existing=make('code_block')
  const edit=existing.tr.insertText('print(1)')
  assert.equal(defaultCodeBlockPosition([edit],existing,existing.apply(edit)),null)
  const before=schema.node('doc',null,[schema.node('paragraph'),schema.node('code_block')])
  const elsewhere=ProseState.create({doc:before,selection:TextSelection.create(before,1)})
  const moveToOld=elsewhere.tr.insertText('x')
  moveToOld.setSelection(TextSelection.create(moveToOld.doc,4))
  assert.equal(defaultCodeBlockPosition([moveToOld],elsewhere,elsewhere.apply(moveToOld)),null)
})

test('split editor adds default language to the new fence and preserves mapped selection',()=>{
  const edit={from:3,to:4,insert:'\x60\x60\x60\nx\n\x60\x60\x60',anchor:7,head:8}
  assert.deepEqual(appendDefaultCodeFence(edit,'javascript'),{...edit,insert:'\x60\x60\x60javascript\nx\n\x60\x60\x60',anchor:17,head:18})
  assert.equal(appendDefaultCodeFence(edit,'plot'),edit)
  assert.equal(appendDefaultCodeFence(null,'javascript'),null)
})
