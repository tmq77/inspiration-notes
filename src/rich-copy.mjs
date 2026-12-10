import MarkdownIt from 'markdown-it'
import {editorViewCtx,serializerCtx} from '@milkdown/kit/core'
import {documentBlocks} from './document-blocks.mjs'
import {markdownInlineInk} from './inline-ink-model.mjs'
import {markdownInlineExtensions} from './inline-extensions.mjs'

const maxSource=200000
const md=new MarkdownIt({html:false}).use(markdownInlineExtensions).use(documentBlocks).use(markdownInlineInk)
const escape=md.utils.escapeHtml
const escapeText=s=>escape(s).replace(/\u0000/g,'�')
const portableHref=s=>{
  if(!s||s.length>4096||!/^https?:\/\//i.test(s)||/[\u0000-\u0020\u007f\\<>"']/u.test(s))return null
  try{
    const url=new URL(s)
    return url.hostname&&!url.username&&!url.password&&['http:','https:'].includes(url.protocol)?url.href:null
  }catch{return null}
}
const omitted=new Set(['note_frontmatter','note_document_toc','note_stable_anchor','note_footnote_section','note_footnote_ref','note_unused_footnote'])
for(const type of omitted)md.renderer.rules[type]=()=>''

md.renderer.rules.note_ink_open=md.renderer.rules.note_ink_close=()=>''
md.renderer.rules.image=(a,i)=>escapeText(a[i].content)
md.renderer.rules.text=(a,i)=>escapeText(a[i].content)
for(const type of ['code_block','fence'])md.renderer.rules[type]=(a,i)=>'<pre><code>'+escapeText(a[i].content)+'</code></pre>\n'
md.renderer.rules.link_open=(a,i)=>{
  const href=portableHref(a[i].attrGet('href'))
  a[i].meta={...a[i].meta,portableHref:href}
  return href?'<a href="'+escape(href)+'">':''
}
md.renderer.rules.link_close=(a,i)=>{
  // Inline link groups are never nested; do not emit an unbalanced tag
  // when the opening token was intentionally stripped.
  while(--i>=0){
    if(a[i].type==='link_open')return a[i].meta?.portableHref?'</a>':''
  }
  return ''
}
const renderToken=md.renderer.renderToken
md.renderer.renderToken=function(tokens,index,opts){
  const t=tokens[index]
  if(!t.attrs?.length)return renderToken.call(this,tokens,index,opts)
  // Drop classes, style, local IDs, alignment CSS, and copied metadata.
  const attrs=t.attrs;t.attrs=null
  try{return renderToken.call(this,tokens,index,opts)}
  finally{t.attrs=attrs}
}
function plainText(tokens){
  const parts=[]
  function visit(rows){
    for(let i=0;i<rows.length;i++){
      const t=rows[i]
      if(omitted.has(t.type))continue
      if(t.type==='inline'){visit(t.children??[]);continue}
      if(['text','image','code_inline'].includes(t.type)){parts.push(t.content);continue}
      if(t.type==='fence'||t.type==='code_block'){parts.push(t.content,'\n');continue}
      if(t.type==='th_close'||t.type==='td_close'){
        if(/^(?:th|td)_open$/.test(rows[i+1]?.type??''))parts.push('\t')
        continue
      }
      if(t.type==='list_item_open')parts.push('• ')
      else if(!t.hidden&&(/^(?:heading|paragraph|tr)_close$/.test(t.type)||['softbreak','hardbreak','hr'].includes(t.type)))parts.push('\n')
      else if(t.type==='paragraph_close'&&t.hidden&&rows[i+1]?.type==='list_item_close')parts.push('\n')
    }
  }
  visit(tokens)
  return parts.join('').replace(/\u0000/g,'�').trim()
}
export function richMarkdownClipboard(markdown){
  if(typeof markdown!=='string'||!markdown.trim())throw new Error('请先选中要复制的正文。')
  if(markdown.length>maxSource)throw new Error('选区过大，请分段复制。')
  const env={},tokens=md.parse(markdown,env)
  const text=plainText(tokens)
  if(!text)throw new Error('该选区没有可复制的正文。')
  const html=md.renderer.render(tokens,md.options,env).trim()
  return {text,html}
}
export function editorRichClipboard(record){
  if(record?.kind==='split'){
    const {doc,selection:{main:{from,to}}}=record.editor.state
    if(to-from>maxSource)throw new Error('选区过大，请分段复制。')
    return richMarkdownClipboard(doc.sliceString(from,to))
  }
  if(record?.kind!=='visual')throw new Error('请先选中要复制的正文。')
  return record.editor.editor.action(ctx=>{
    const {selection,schema}=ctx.get(editorViewCtx).state
    if(selection.empty)throw new Error('请先选中要复制的正文。')
    if(selection.to-selection.from>maxSource)throw new Error('选区过大，请分段复制。')
    const slice=selection.content()
    if(!slice.content.size)throw new Error('该选区没有可复制的正文。')
    const body=slice.content.firstChild?.isInline?schema.nodes.paragraph.create(null,slice.content):slice.content
    const isolated=schema.topNodeType.create(null,body)
    const markdown=ctx.get(serializerCtx)(isolated)
    return richMarkdownClipboard(markdown)
  })
}
