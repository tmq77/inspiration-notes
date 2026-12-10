import assert from 'node:assert/strict'
import test from 'node:test'
import {makeTransclusion,findTransclusions,resolveTransclusion,staticExcerpt,expandTransclusions} from '../src/note-transclusion.mjs'

const file='会议/日报.md'
const current='小组/周报.md'
const ref='../%E4%BC%9A%E8%AE%AE/%E6%97%A5%E6%8A%A5.md#section-abcdef'
const link='[引用正文]('+ref+' "inspiration:include")'
const source='# 记录\n\n<a id="section-abcdef"></a>\n\n## 结论\n\n这是选中的章节。\n\n![图](./图片/a.png "图注") 和 [细节](#记录)\n\n<a id="section-fecbad"></a>\n\n### 小节\n\n[同目录](./细节.md)\n\n## 不可包含\n\n秘密'
const read=async target=>target===file?{text:source}:null

test('standalone references are human-readable and code or contextual links are inert',()=>{
  assert.equal(makeTransclusion(current,file,'section-abcdef'),link)
  assert.equal(makeTransclusion(file,file,'section-abcdef'),null)
  const body='前言\r\n\r\n'+link+'\r\n\r\n```md\r\n'+link+'\r\n```\r\n\r\n> '+link+'\r\n\r\n文内 '+link
  const result=findTransclusions(body)
  assert.equal(result.length,1)
  assert.equal(result[0].href,ref)
  assert.equal(body.slice(result[0].start,result[0].end),link)
})

test('resolves the exact fixed section, with subheadings and rebased local paths; original is untouched',async()=>{
  const r=await resolveTransclusion({from:current,href:ref,read})
  assert.equal(r.ok,true)
  assert.equal(r.title,'结论')
  assert.equal(r.to,file)
  assert.match(r.markdown,/^## 结论/)
  assert.match(r.markdown,/### 小节/)
  assert.match(r.markdown,/\.\.\/%E4%BC%9A%E8%AE%AE\/%E5%9B%BE%E7%89%87\/a\.png "图注"/)
  assert.match(r.markdown,/\.\.\/%E4%BC%9A%E8%AE%AE\/%E6%97%A5%E6%8A%A5\.md#%E8%AE%B0%E5%BD%95/)
  assert.match(r.markdown,/\.\.\/%E4%BC%9A%E8%AE%AE\/%E7%BB%86%E8%8A%82\.md/)
  assert.doesNotMatch(r.markdown,/section-fecbad|秘密/)
  const fixed=staticExcerpt(r)
  assert.ok(fixed.includes('[来源]('+ref+')'))
  assert.doesNotMatch(fixed,/inspiration:include/)
  assert.equal((await read(file)).text,source)
})

test('missing or duplicated fixed IDs never fall back to a matching visible title',async()=>{
  for(const text of [source.replace('section-abcdef','section-123456'),source+'\n\n<a id="section-abcdef"></a>\n\n## 同名']) {
    const r=await resolveTransclusion({from:current,href:ref,read:async()=>text})
    assert.equal(r.ok,false)
    assert.match(r.message,/锚点/)
  }
  assert.match((await resolveTransclusion({from:current,href:ref,read:async()=>{throw Error('ENOENT')}})).message,/来源/)
  assert.equal((await resolveTransclusion({from:current,href:'../../私密.md#section-abcdef',read:async()=>assert.fail('untrusted read')})).ok,false)
})

test('nested dynamic markers remain links and export gives an ordinary visible error when a source disappears',async()=>{
  const nested='[引用正文](../%E5%B0%8F%E7%BB%84/%E5%91%A8%E6%8A%A5.md#section-fedcba "inspiration:include")'
  let reads=0
  const withNested=async()=>{reads++;return source.replace('这是选中的章节。',nested)}
  const output=await expandTransclusions({from:current,text:link+'\n\n'+link,read:withNested})
  assert.equal(reads,1)
  assert.doesNotMatch(output,/inspiration:include/)
  assert.match(output,/\[引用正文\]\(#section-fedcba\)/)
  const broken=await expandTransclusions({from:current,text:link+'\n',read:async()=>null})
  assert.match(broken,/引用失效/)
  assert.match(broken,/\[来源\]/)
})

test('rebasing preserves precise destinations containing punctuation and never promotes raw HTML',async()=>{
  const markdown='[带括号](a](x.md))\n\n[查询](<查询.md?value=)>)\n\n<img src=x onerror=alert(7)>\n\n```md\n<img src=x onerror=alert(7)>\n```'
  const result=await resolveTransclusion({from:current,href:ref,read:async()=>source.replace('这是选中的章节。',markdown)})
  assert.equal(result.ok,true)
  assert.match(result.markdown,/a%5D%28x\.md%29\)/)
  assert.match(result.markdown,/\?value=%29\)/)
  assert.match(result.markdown,/^&lt;img .+&gt;$/m)
  assert.match(result.markdown,/```md\n<img src=x onerror=alert\(7\)>/)
})

test('a formula block cannot smuggle a dynamic link or fake fixed heading',async()=>{
  const math='$$\n\n'+link+'\n\n<a id="section-abcdef"></a>\n\n## 公式中的文本\n\n$$\n'
  assert.deepEqual(findTransclusions(math),[])
  const absent=await resolveTransclusion({from:current,href:ref,read:async()=>math})
  assert.equal(absent.ok,false)
  assert.equal(absent.reason,'anchor')
  const linked=await resolveTransclusion({from:current,href:ref,read:async()=>source.replace('这是选中的章节。',()=>math.replaceAll('section-abcdef','section-123456'))})
  assert.equal(linked.ok,true)
  assert.match(linked.markdown,/inspiration:include/)
  const metadata='---\nnotes: |\n\n  '+link+'\n---\n'
  assert.equal(findTransclusions(metadata).length,0)
})

test('rebasing preserves canonical inline marks but does not trust foreign HTML lookalikes',async()=>{
  const mark='<mark data-note-ink="circle" data-note-ink-color="violet">重点 &#38; 测试</mark>'
  const lookalike='<mark data-note-ink="circle" data-note-ink-color="violet" onclick="alert(4)">不要执行</mark>'
  const output=await resolveTransclusion({from:current,href:ref,read:async()=>source.replace('这是选中的章节。',mark+' 跟 '+lookalike)})
  assert.equal(output.ok,true)
  assert.ok(output.markdown.includes(mark))
  assert.ok(!output.markdown.includes(lookalike))
  assert.match(output.markdown,/&lt;mark.*onclick/)
})
