import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EditorState} from '@codemirror/state'
import * as table from '../src/editor-context-table.mjs'
const sample=['| 第一列 | 第二列 |','| :--- | ---: |','| 含 \\| 原文 | 数据 |','| 下一格 | 保留 |'].join('\n')
const info=(source=sample,loc='数据')=>{
 const state=EditorState.create({doc:source,selection:{anchor:source.indexOf(loc)}})
 return table.sourceTableContext(state)
}
test('保留单元格原始内容、转义竖线与对齐分隔符',()=>{
 const ctx=info()
 assert.equal(ctx.column,1)
 const added=table.sourceTableAction(ctx,'column-add')
 assert.deepEqual(added.insert.split('\n'),[
  '| 第一列 | 第二列 |   |','| :--- | ---: | --- |','| 含 \\| 原文 | 数据 |   |','| 下一格 | 保留 |   |'
 ])
 assert.equal(added.insert.slice(0,added.anchor).split('\n').at(-1),'| 含 \\| 原文 | 数据 | ')
 const separator=table.sourceTableAction(info(sample,'---:'),'column-add')
 assert.equal(separator.insert.slice(0,separator.anchor),'| 第一列 | 第二列 | ')
 assert.match(table.sourceTableAction(ctx,'row-add').insert,/数据 \|\n\|   \|   \|\n\| 下一格/)
 assert.match(table.sourceTableAction(ctx,'column-delete').insert,/含 \\\| 原文/)
 assert.match(table.sourceTableAction(ctx,'center').insert,/\| :--- \| :---: \|/)
})
test('源码插入行保留当前列，表头和对齐行都指向第一行正文',()=>{
 for(const loc of ['第二列','---:','数据','保留']){
   const edit=table.sourceTableAction(info(sample,loc),'row-add')
   const before=edit.insert.slice(0,edit.anchor).split('\n')
   assert.equal(before.length,Math.max(2,info(sample,loc).row+1)+1)
   assert.equal(before.at(-1),'|   | ')
   assert.equal(edit.insert.slice(edit.anchor).split('\n')[0],'  |')
 }
})
test('保护表头和最少一行内容，拒绝代码围栏、引用和不规则行',()=>{
 const head=info(sample,'第一列')
 assert.equal(table.sourceTableAction(head,'row-delete'),null)
 assert.equal(table.sourceTableAction(info(sample.split('\n').slice(0,3).join('\n')),'row-delete'),null)
 assert.equal(info('```md\n'+sample+'\n```'),null)
 assert.equal(info(sample.split('\n').map(x=>'> '+x).join('\n')),null)
 assert.equal(info(sample.replace('| 下一格 | 保留 |','| 下 |')),null)
})
