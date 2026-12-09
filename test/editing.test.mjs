import test from 'node:test'
import assert from 'node:assert/strict'
import {editSource,tableMarkdown,sourceBlock,sourceLink,linkText,cleanHref,keyboardCommand} from '../src/editing.mjs'

test('matches Windows keys, including shifted brackets, without stealing IME or AltGraph',()=>{
 const mod={ctrlKey:true}
 assert.equal(keyboardCommand({...mod,key:'1'}),'h1')
 assert.equal(keyboardCommand({...mod,key:'/',code:'Slash'}),'mode')
 assert.equal(keyboardCommand({...mod,key:'{',code:'BracketLeft',shiftKey:true}),'ordered')
 assert.equal(keyboardCommand({...mod,key:'}',code:'BracketRight',shiftKey:true}),'bullet')
 assert.equal(keyboardCommand({...mod,key:'T'}),'table')
 assert.equal(keyboardCommand({...mod,key:'x',shiftKey:true}),'task')
 assert.equal(keyboardCommand({...mod,key:'b',isComposing:true}),null)
 assert.equal(keyboardCommand({...mod,key:'b',altKey:true}),null)
 assert.equal(keyboardCommand({...mod,key:'b',shiftKey:true}),null)
 for(let i=0;i<=6;i++)assert.equal(keyboardCommand({...mod,key:String(i)}),'h'+i)
})
test('changes heading level, then restores paragraph without duplicating hashes',()=>{
 const text='## 第一段\n第二段'
 const h=editSource('h1',text,4,4)
 assert.deepEqual([h.from,h.to,h.insert],[0,6,'# 第一段'])
 assert.equal(editSource('h0',h.insert,3,3).insert,'第一段')
})
test('toggles emphasis, preserves selections, and does not change adjacent content',()=>{
 let e=editSource('bold','你好世界',1,3)
 assert.deepEqual(e,{from:1,to:3,insert:'**好世**',anchor:3,head:5})
 const applied='你'+e.insert+'界'
 assert.equal(editSource('bold',applied,e.anchor,e.head).insert,'好世')
 assert.equal(editSource('italic','中文',0,2).insert,'*中文*')
})
test('adding italic inside bold keeps both, and toggling italic off keeps bold',()=>{
 const e=editSource('italic','**中文**',2,4)
 assert.equal('**'+e.insert+'**','***中文***')
 const toggle=editSource('italic','***中文***',3,5)
 assert.equal('***中文***'.slice(0,toggle.from)+toggle.insert+'***中文***'.slice(toggle.to),'**中文**')
})
test('renders list / quote markers and wraps code without destroying the text',()=>{
 const s='甲\n乙'
 assert.equal(editSource('ordered',s,0,s.length).insert,'1. 甲\n2. 乙')
 assert.equal(editSource('task',s,0,s.length).insert,'- [ ] 甲\n- [ ] 乙')
 assert.equal(editSource('bullet',s,0,s.length).insert,'- 甲\n- 乙')
 assert.equal(editSource('quote','> 甲',2,2).insert,'甲')
 const fenced=editSource('code',s,0,s.length).insert
 assert.equal(fenced,String.fromCharCode(96).repeat(3)+'\n甲\n乙\n'+String.fromCharCode(96).repeat(3))
})
test('keeps the current block and inserts the 2-by-3 table beneath it',()=>{
 const table=tableMarkdown(3,2)
 assert.deepEqual(table.split('\n'),['|  |  |','| --- | --- |','|  |  |','|  |  |'])
 assert.throws(()=>tableMarkdown(1,2))
 assert.throws(()=>tableMarkdown(3,100))
 const e=sourceBlock('已有文字\n下一段',2,table)
 assert.equal(e.from,4)
 assert.equal(e.insert,'\n\n'+table+'\n')
})
test('edits the current link and validates the address before changes',()=>{
 const s='前 [中文](https://example.com) 后'
 const l=sourceLink(s,5,5)
 assert.deepEqual([l.from,l.to,l.label,l.href],[2,27,'中文','https://example.com'])
 assert.equal(linkText(l.label,cleanHref('笔记 1.md')),'[中文](笔记%201.md)')
 assert.throws(()=>cleanHref('javascript:alert(1)'))
})
