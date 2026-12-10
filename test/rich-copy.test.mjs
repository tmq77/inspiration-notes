import {test} from 'node:test'
import assert from 'node:assert/strict'
import {richMarkdownClipboard} from '../src/rich-copy.mjs'
import native from '../src/rich-copy.cjs'

test('renders readable native formats without carrying local URLs or images',()=>{
 const data=richMarkdownClipboard('# 审阅\n\n- **加粗** [保留](https://example.test/path?a=1&b=2)\n- [本地](./目录.md) ![草图](https://example.test/img.png)\n\n| 表头 | 内容 |\n| :---: | --- |\n| 一 | 二 |')
 assert.match(data.html,/<h1>审阅<\/h1>/)
 assert.match(data.html,/<strong>加粗<\/strong>/)
 assert.match(data.html,/<a href="https:\/\/example.test\/path\?a=1&amp;b=2">保留<\/a>/)
 assert.match(data.html,/<table>/)
 assert.doesNotMatch(data.html,/<img|目录\.md|img\.png|style=|<a>本地/)
 assert.match(data.text,/表头\t内容/)
 assert.match(data.text,/草图/)
 const writes=[]
 assert.equal(native.writeRichClipboard({write:formats=>writes.push(formats)},data),true)
 assert.deepEqual(writes,[data])
})
test('literal Markdown HTML and scripts are text, metadata is omitted, code delimiter not copied',()=>{
 const data=richMarkdownClipboard('---\ntitle: Private tag\n---\n\n<style>规则</style>\n\n```text\n世界 < 2\n```')
 assert.doesNotMatch(data.html,/Private tag|<style>|class=/)
 assert.match(data.html,/&lt;style&gt;/)
 assert.match(data.html,/<pre><code>世界 &lt; 2/)
})
test('only narrowly allowed HTML and safe HTTP(S) anchors cross clipboard bridge',()=>{
 const writes=[],clipboard={write:formats=>writes.push(formats)}
 for(const html of ['<div onclick="x">文字</div>','<img src="https://example.test/a">','<a href="file:///x">文字</a>',
   '<a href="https://x@a.test">文字</a>','<p class="a">文字</p>','<h1>Hi</h1><!--foo-->']){
   assert.throws(()=>native.writeRichClipboard(clipboard,{text:'文字',html}),{code:'INVALID'})
 }
 assert.throws(()=>native.writeRichClipboard(clipboard,{text:'a'.repeat(1048577),html:'<p>x</p>'}),{code:'LIMIT'})
 assert.throws(()=>native.writeRichClipboard(clipboard,null),{code:'INVALID'})
 assert.deepEqual(writes,[])
})

test('standalone inline ink copies readable text without internal markup',()=>{
 const data=richMarkdownClipboard('<mark data-note-ink="circle" data-note-ink-color="violet">重点 &#38; 笔记</mark>')
 assert.equal(data.text,'重点 & 笔记')
 assert.equal(data.html,'<p>重点 &amp; 笔记</p>')
 assert.equal(native.writeRichClipboard({write:()=>{}},data),true)
})
