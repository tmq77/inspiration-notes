import MarkdownIt from 'markdown-it'
import {headingHref,makeNoteLink} from './note-navigation.mjs'
import {prepareExtract} from './extract-note-model.mjs'

const md=new MarkdownIt({html:true})
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase()
const invalid=()=>new Error('请选择当前项目中另一篇 Markdown 笔记。')

export function formatDroppedNote(ticket,active,drag){
  if(!ticket||!active?.project||!drag||ticket.project!==active.project||ticket.project!==drag.project||ticket.source!==drag.source||equal(active.file,ticket.source))throw invalid()
  const markdown=makeNoteLink(active.file,ticket.source),href=headingHref(active.file,ticket.source,'')
  if(!markdown||!href)throw invalid()
  return {markdown,href,label:ticket.source.split('/').at(-1).replace(/\.md$/i,'')}
}

export function prepareAppend(original,selection,{source,target}){
  if(equal(source,target))throw invalid()
  const link=makeNoteLink(target,source),href=headingHref(target,source,'')
  if(!link||!href)throw invalid()
  if(/inspiration:(?:include|anchor)/i.test(selection))throw new Error('请勿追加动态引用或固定锚点，避免改变它们的指向。')
  const folder=target.split('/').slice(0,-1).join('/')
  const {text:excerpt,images}=prepareExtract(selection.replace(/\r\n?/g,'\n'),{source,folder})
  const suffix=(original?'\n\n':'')+'> 摘自：'+link+'\n\n'+excerpt
  const text=original+suffix
  const line=original.split('\n').length-1+(original?2:0)
  const sourceVisible=md.parse(text,{}).some(t=>t.type==='inline'&&t.map?.[0]===line&&
    t.children?.some(c=>c.type==='link_open'&&decodeURI(c.attrGet('href'))===decodeURI(href)))
  if(!sourceVisible)throw new Error('目标笔记末尾可能有未闭合的代码块或 HTML，请先修正后再追加。')
  return {text,suffix,images}
}
