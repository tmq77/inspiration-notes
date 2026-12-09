import {test} from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {documentBlocks,headingChoices,findHeading} from '../src/document-blocks.mjs'
import {headingHref,parseNoteDestination} from '../src/note-navigation.mjs'

test('标题索引保留章节上下文并识别重复中文标题和现有锚点',()=>{
 const md=new MarkdownIt().use(documentBlocks)
 const source='# 第一章\n\n## 实验 **结果**\n\n# 第二章\n\n## 实验结果\n\n## 实验 结果\n\n```txt\n# 不是标题\n```'
 const rows=headingChoices(md.parse(source,{}))
 assert.deepEqual(rows.map(x=>[x.label,x.slug,x.parents]),[
  ['第一章','第一章',[]],['实验 结果','实验-结果',['第一章']],['第二章','第二章',[]],
  ['实验结果','实验结果',['第二章']],['实验 结果','实验-结果-1',['第二章']]
 ])
 assert.equal(findHeading(rows,'实验-结果-1').line,8)
 assert.equal(findHeading(rows,rows[1].id),rows[1])
})
test('相对链接编码中文、空格和片段，不放行项目越界',()=>{
 const from='项目甲/周 计划.md',to='资料/实验 数据.md'
 const href=headingHref(from,to,'实验-结果-1')
 assert.equal(href,'../%E8%B5%84%E6%96%99/%E5%AE%9E%E9%AA%8C%20%E6%95%B0%E6%8D%AE.md#%E5%AE%9E%E9%AA%8C-%E7%BB%93%E6%9E%9C-1')
 assert.deepEqual(parseNoteDestination(from,href),{file:to,heading:'实验-结果-1'})
 assert.deepEqual(parseNoteDestination(from,headingHref(from,from,'第一章')),{file:from,heading:'第一章'})
 assert.equal(parseNoteDestination(from,'../../outside.md#target'),null)
 assert.equal(parseNoteDestination(from,'#%ff'),null)
})
