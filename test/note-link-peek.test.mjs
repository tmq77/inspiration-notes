import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {documentBlocks,headingChoices} from '../src/document-blocks.mjs'
import {localPeekDestination, noteLinkExcerpt} from '../src/note-link-peek.mjs'

const parser=new MarkdownIt().use(documentBlocks)
const headings=text=>headingChoices(parser.parse(text,{}))

test('preview resolves only same-project relative Markdown and heading links',()=>{
  assert.deepEqual(localPeekDestination('log/today.md','../work/plan.md#%E4%B8%8B%E4%B8%80%E6%AD%A5'),{file:'work/plan.md',heading:'下一步'})
  assert.deepEqual(localPeekDestination('log/today.md','#heading-2'),{file:'log/today.md',heading:'heading-2'})
  for(const href of ['https://example.com/doc.md','file:///home/a.md','inspiration://notes/a.md','../../outside.md','%2Fsecret.md','../image.png','#note-footnote-1','#note-footnote-ref-1','#note-document-toc'])assert.equal(localPeekDestination('log/today.md',href),null,href)
})

test('fixed and duplicate headings preview the actual chosen section, never a neighboring title',()=>{
  const text='## 计划\n旧版\n\n<a id="section-bbbbbb"></a>\n\n## 计划\n**新版内容**\n- 下周开始\n\n## 其他\n必须忽略\n'
  const fixed=noteLinkExcerpt({text,heading:'section-bbbbbb',headings})
  assert.equal(fixed.title,'计划')
  assert.deepEqual(fixed.lines,['**新版内容**','- 下周开始'])
  assert.deepEqual(noteLinkExcerpt({text,heading:'计划-1',headings}),fixed)
  assert.deepEqual(noteLinkExcerpt({text:text.replace('section-bbbbbb','section-cccccc'),heading:'section-bbbbbb',headings}),{status:'missing'})
  assert.deepEqual(noteLinkExcerpt({text:text+'\n<a id="section-bbbbbb"></a>\n\n# 重复固定锚点\n',heading:'section-bbbbbb',headings}),{status:'missing'})
})

test('plain note excerpts skip metadata, bound length, and retain literal script-looking text',()=>{
  const text='---\nsecret: 不在提示显示\n---\n\n# 标题\n\n<script>no()</script>\n'+('🍵'.repeat(1500))+'\n最后一行不显示\n'
  const out=noteLinkExcerpt({text,heading:'',headings})
  assert.equal(out.title,'标题')
  assert.equal(out.lines[0],'<script>no()</script>')
  assert.equal(out.lines[1].endsWith('…'),true)
  assert.ok([...out.lines[1]].length<=97)
  assert.ok(!out.lines.join('').includes('secret'))
  assert.deepEqual(noteLinkExcerpt({text:'无标题的第一行\n第二行\n第三行\n第四行\n第五行',headings}).lines,['无标题的第一行','第二行','第三行','第四行'])
})

test('setext heading stops before next same-level title and oversized anchors stay unresolved explicitly',()=>{
  const text='第一节\n-------\n开头\n\n第二节\n-------\n别读到这里\n'
  assert.deepEqual(noteLinkExcerpt({text,heading:'第一节',headings}).lines,['开头'])
  assert.deepEqual(noteLinkExcerpt({text:'x'.repeat(1024*1024+1),heading:'任意位置',headings:()=>assert.fail('should not parse huge note')}),{status:'large'})
})
