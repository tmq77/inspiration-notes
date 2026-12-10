import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {decodeFenceInfo,encodeFenceInfo,inspectCodeFences,installCodeLineHighlightFence,formatHighlightLines,parseHighlightLines,sourceHighlightEdit,toggleHighlightLine} from '../src/code-line-highlights.mjs'

test('fence metadata is additive, conventional language is unchanged and ordinary unknown metadata is retained',()=>{
  const parsed=decodeFenceInfo('javascript custom-token inspiration-lines=2,4-6 foo')
  assert.deepEqual(parsed,{language:'javascript',meta:'custom-token foo',lines:[2,4,5,6],valid:true})
  assert.equal(encodeFenceInfo(parsed,[1,2]),'javascript custom-token foo inspiration-lines=1-2')
  const none=decodeFenceInfo('inspiration-lines=1')
  assert.equal(none.language,'')
  assert.equal(encodeFenceInfo(none,[]),'')
  assert.equal(decodeFenceInfo('js inspiration-lines=1 inspiration-lines=2').valid,false)
  assert.equal(decodeFenceInfo('js inspiration-lines=9-2').valid,false)
})
test('selection ranges are sorted, compact and strictly bounded',()=>{
  assert.deepEqual(parseHighlightLines('3,1,2-4,7'),[1,2,3,4,7])
  assert.equal(parseHighlightLines('1-900000000'),null)
  assert.equal(parseHighlightLines('0'),null)
  assert.deepEqual(toggleHighlightLine([1,2,5],2,5),[1,5])
  assert.equal(formatHighlightLines([1,2,5,6,7]),'1-2,5-7')
})
test('Markdown output preserves code bytes/escaping and adds only a safe data attribute',()=>{
  const md=new MarkdownIt().use(installCodeLineHighlightFence)
  const html=md.render('\`\`\`js inspiration-lines=2,3\n<test> & \"\nreturn 2;\n\`\`\`')
  assert.match(html,/class="language-js"/)
  assert.match(html,/data-note-code-highlight="2"/)
  assert.match(html,/&lt;test&gt; &amp; &quot;\nreturn 2;/)
  assert.doesNotMatch(md.render('\`\`\`js inspiration-lines=900000000\nexample\n\`\`\`'),/data-note-code-highlight/)
})
test('source changes replace only the fence metadata, not code or later blocks',()=>{
  const md='Outside\n\n~~~js   opaque\nif (x) {\n  return 1;\n}\n~~~\n\n> `example`\n'
  const [fence]=inspectCodeFences(md)
  assert.deepEqual([fence.startLine,fence.lineCount],[3,3])
  const {from,to,insert}=sourceHighlightEdit(md,fence,[2])
  const result=md.slice(0,from)+insert+md.slice(to)
  assert.equal(result,md.replace('opaque','opaque inspiration-lines=2'))
  const record=inspectCodeFences(result)[0]
  const undone=sourceHighlightEdit(result,record,[])
  assert.equal(result.slice(0,undone.from)+undone.insert+result.slice(undone.to),md)
})
test('source block scanning does not offer controls for specialized diagram fences or embedded fence examples',()=>{
  const md='\`\`\`\`js\n\`\`\`plot\n2*x\n\`\`\`\n\`\`\`\`\n\n\`\`\`plot\nx\n\`\`\`'
  assert.deepEqual(inspectCodeFences(md).map(x=>x.startLine),[1])
})
