import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as menu from '../src/editor-context-model.mjs'
const ids=groups=>groups.flatMap(g=>g.items.map(a=>a.id))
test('正文与无选择区不出现不能用的格式操作',()=>{
 assert.deepEqual(ids(menu.editorContextRows({selected:false})),['paste'])
 assert.deepEqual(ids(menu.editorContextRows({selected:true,format:true,link:true,highlight:true})),['cut','copy','paste','bold','highlight','link','table','embed-note','note-stamp','formula-builder','extract-note','append-note'])
})
test('代码区不给格式；表格只出有效的表操作',()=>{
 assert.deepEqual(ids(menu.editorContextRows({selected:true,code:true})),['cut','copy','paste','code-copy','code-language','code-lines'])
 assert.deepEqual(ids(menu.editorContextRows({table:{rowDelete:false,columnDelete:true}})),['paste','table/row-add','table/column-add','table/column-delete'])
})
test('右键菜单不越过窗口，靠边时向内摆放',()=>{
 assert.deepEqual(menu.menuPosition(790,594,260,200,800,600),{left:532,top:392})
 assert.deepEqual(menu.menuPosition(60,80,200,200,800,600),{left:60,top:80})
})
test('源码高亮增加或取消符合现有语法的标记',()=>{
 assert.deepEqual(menu.sourceHighlight('甲关键字乙',1,4),{from:1,to:4,insert:'==关键字==',selectionFrom:3,selectionTo:6})
 assert.deepEqual(menu.sourceHighlight('==关键字==',2,5),{from:0,to:7,insert:'关键字',selectionFrom:0,selectionTo:3})
 assert.equal(menu.sourceHighlight('第一行\n第二行',0,7),null)
 assert.equal(menu.sourceHighlight('关键 `代码`',0,7),null)
})

test('可编辑正文选区显示富文本复制，普通复制和纯文本粘贴仍在',()=>{
  assert.deepEqual(ids(menu.editorContextRows({selected:true,format:true,richCopy:true})).slice(0,4),['cut','copy','rich-copy','paste'])
  assert.ok(!ids(menu.editorContextRows({selected:true,code:true,richCopy:true})).includes('rich-copy'))
  assert.ok(!ids(menu.editorContextRows({selected:false,format:true,richCopy:true})).includes('rich-copy'))
})
