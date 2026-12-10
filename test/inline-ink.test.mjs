import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {inkMarkdown,readInk,markdownInlineInk,sourceInkChange,remarkInkTree} from '../src/inline-ink-model.mjs'

test('portable mark embeds accessible raw text, while accepting only known style and color',()=>{
  const original='圈出 A&B <字> *项目* 👋'
  const source=inkMarkdown(original,{kind:'circle',color:'violet'})
  assert.match(source,/^<mark data-note-ink="circle" data-note-ink-color="violet">/)
  assert.equal(readInk(source)?.text,original)
  assert.equal(inkMarkdown(original,{kind:'circle',color:'red;url(x)'}),null)
  assert.equal(readInk(source.replace('>圈出',' onclick="bad()">圈出')),null)
})
test('only marked prose gains a decoration; fences, escaped and untrusted raw HTML remain inert',()=>{
  const md=new MarkdownIt({html:false}).use(markdownInlineInk)
  const raw=inkMarkdown('关键决定',{kind:'underline',color:'blue'})
  assert.match(md.render(raw),/<mark data-note-ink="underline" data-note-ink-color="blue">关键决定<\/mark>/)
  assert.doesNotMatch(md.render('~~~html\n'+raw+'\n~~~'),/<mark/)
  assert.doesNotMatch(md.render('\\'+raw),/<mark/)
  assert.doesNotMatch(md.render(raw.replace('>关键',' onmouseover="bad()">关键')),/<mark/)
})
test('source action preserves prose, protects code and updates/removes the same mark only',()=>{
  const md=new MarkdownIt({html:false}).use(markdownInlineInk)
  const plain='第一段\n\n这是重点内容。'
  const highlight={kind:'highlight',color:'amber'}
  const from=plain.indexOf('重点')
  const change=sourceInkChange(md,plain,from,from+2,highlight)
  assert.equal(change?.insert,inkMarkdown('重点',highlight))
  assert.equal(sourceInkChange(md,'`重点`',1,3,highlight),null)
  assert.equal(sourceInkChange(md,'**重点**',2,4,highlight),null)
  const edited=plain.slice(0,from)+change.insert+plain.slice(from+2)
  assert.deepEqual(sourceInkChange(md,edited,from+change.insert.indexOf('重点'),from+change.insert.indexOf('重点')+2,null),
    {from,to:from+change.insert.length,insert:'重点'})
})
test('remark accepts only one isolated mark and retains its text and attributes',()=>{
  const mark=inkMarkdown('标注 & 文字',{kind:'circle',color:'violet'})
  const [head]=mark.match(/^<mark[^>]*>/)
  const tree={type:'root',children:[{type:'paragraph',children:[{type:'html',value:head},{type:'text',value:'标注 & 文字'},{type:'html',value:'</mark>'}]},{type:'code',value:mark}]}
  remarkInkTree(tree)
  assert.equal(tree.children[0].children[0].type,'noteInk')
  assert.equal(tree.children[0].children[0].children[0].value,'标注 & 文字')
  assert.equal(tree.children[1].value,mark)
})
