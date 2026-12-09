import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {unified} from 'unified'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'
import {markdownCallouts,calloutKinds,remarkCallouts,stringifyCallout} from '../src/callouts.mjs'

const md=new MarkdownIt().use(markdownCallouts)
const unifiedEditor=unified().use(remarkParse).use(remarkCallouts).use(remarkStringify,{handlers:{noteCallout:stringifyCallout}})

test('recognizes all five portable marker types and retains rich block content',()=>{
  assert.deepEqual(Object.keys(calloutKinds),['note','tip','important','warning','caution'])
  for(const [type,label] of Object.entries(calloutKinds)){
    const html=md.render('> [!'+type.toUpperCase()+']\n> **正文**\n>\n> - 任务')
    assert.match(html,new RegExp('data-note-callout="'+type+'"'))
    assert.match(html,new RegExp('callout-heading">'+label+'</div>'))
    assert.match(html,/<strong>正文<\/strong>/)
    assert.match(html,/<li>任务<\/li>/)
    assert.doesNotMatch(html,/\[!/)
  }
})

test('does not recognize ordinary, escaped, nested text inside code, or extra marker text',()=>{
  for(const text of [
    '> 普通引用', '> [!UNKNOWN]\n> abc', '> before [!TIP]', '> [!NOTE] suffix',
    '> \\[!NOTE]\n> body','> `[!NOTE]`\n> body', '```md\n> [!NOTE]\n> body\n```'
  ]){
    assert.doesNotMatch(md.render(text),/data-note-callout=/,text)
    const tree=unifiedEditor.runSync(unifiedEditor.parse(text),text)
    assert.ok(tree.children.every(node=>node.type!=='noteCallout'),text)
  }
})

test('handles an empty callout and both soft and hard Markdown line breaks',()=>{
  assert.match(md.render('> [!NOTE]'),/data-note-callout="note"/)
  assert.doesNotMatch(md.render('> [!NOTE]'),/<p><\/p>/)
  for(const join of ['\n','  \n','\n>\n']){
    const text='> [!NOTE]'+join+'> 正文'
    assert.match(md.render(text),/data-note-callout="note"/)
    assert.match(md.render(text),/<p>正文<\/p>/)
    const tree=unifiedEditor.runSync(unifiedEditor.parse(text),text)
    assert.equal(tree.children[0]?.type,'noteCallout',text)
    assert.equal(tree.children[0]?.children[0]?.children[0]?.value,'正文',text)
  }
})

test('editing serializer keeps literal unescaped marker and preserves nested note blocks',()=>{
  const source='> [!TIP]\n> **旧内容**\n>\n> > [!CAUTION]\n> > 子引用'
  const tree=unifiedEditor.runSync(unifiedEditor.parse(source),source)
  assert.equal(tree.children[0].type,'noteCallout')
  assert.equal(tree.children[0].children[1].type,'noteCallout')
  tree.children[0].children[0].children[0].children[0].value='新内容'
  const saved=unifiedEditor.stringify(tree)
  assert.match(saved,/^> \[!TIP\]/)
  assert.match(saved,/> > \[!CAUTION\]/)
  assert.doesNotMatch(saved,/\\\[!/)
  assert.equal(md.render(saved),md.render(source.replace('旧内容','新内容')))
})

test('detects markers after Crepe split text tokens without position metadata',()=>{
  const source='> [!TIP]\n> 正文'
  const ast=unifiedEditor.parse(source)
  ast.children[0].children[0].children=[
    {type:'text',value:'[!TIP]'}, {type:'break',data:{isInline:true}},
    {type:'text',value:'正文'}
  ]
  const tree=unifiedEditor.runSync(ast,source)
  assert.equal(tree.children[0].type,'noteCallout')
  assert.deepEqual(tree.children[0].children[0].children,[{type:'text',value:'正文'}])
})
