import MarkdownIt from 'markdown-it'
import {parseNoteDestination,headingHref} from './note-navigation.mjs'
import {frontMatterRange} from './document-blocks.mjs'

const parser=new MarkdownIt({html:false})
const verify=new MarkdownIt({html:false})
const message='选区包含不能安全拆分的内容，请选择完整段落，或先处理链接、脚注和锚点。'
const unsafe=()=>new Error(message)
const encode=s=>encodeURIComponent(s).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())
const pathPart=part=>Boolean(part)&&part!=='.'&&part!=='..'&&part.length<=255&&!/[<>:"/\\|?*\x00-\x1f]/.test(part)&&!/[. ]$/.test(part)
const parent=file=>file.split('/').slice(0,-1)
function imageParts(source,raw){
  if(/[?#]/.test(raw)||raw.startsWith('/')||raw.includes('\\'))throw unsafe()
  let stack=parent(source)
  for(const part of raw.split('/')){
    let item
    try{item=decodeURIComponent(part)}catch{throw unsafe()}
    if(item==='..'){if(!stack.length)throw unsafe();stack.pop()}
    else if(item!=='.'){if(!pathPart(item))throw unsafe();stack.push(item)}
  }
  if(!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(stack.at(-1)??''))throw unsafe()
  return stack
}
function relative(start,end){
  let same=0
  while(same<start.length&&same<end.length&&start[same]===end[same])same++
  const result=[...Array(start.length-same).fill('..'),...end.slice(same).map(encode)].join('/')
  return result.startsWith('../')?result:'./'+result
}
const starts=text=>[0,...Array.from(text.matchAll(/\n/g),x=>x.index+1),text.length]
const complete=/^\[(?:\^|TOC\s*\])/im
const references=/\[[^\]\n]{0,512}\]\s*\[[^\]\n]{0,512}\]|^ {0,3}\[[^\]\n]+\]:|\[\^[^\]\n]+\]/m
function prepareReader(md){
  const key=Symbol()
  for(const type of ['link','image']){
    const original=md.inline.ruler.__rules__.find(rule=>rule.name===type).fn
    md.inline.ruler.at(type,(state,silent)=>{
      if(silent||!state.env[key])return original(state,silent)
      const start=state.pos
      const list=state.env[key]
      const out=original(state,silent)
      if(!out)return out
      const post=state.pos
      state.pos=start
      const label=md.helpers.parseLinkLabel(state,start+(type==='image'?1:0),type==='link')
      state.pos=post
      if(label<0||state.src[label+1]!=='(')throw unsafe()
      let pos=label+2
      while(/\s/.test(state.src[pos]??''))pos++
      const d=md.helpers.parseLinkDestination(state.src,pos,post)
      if(!d.ok||d.pos===pos)throw unsafe()
      list.push({from:pos,to:d.pos,raw:d.str,image:type==='image'})
      return out
    })
  }
  return (inline,env)=>{
    const refs=[]
    env[key]=refs
    try{md.inline.parse(inline,md,env,[])}finally{delete env[key]}
    return refs
  }
}
const inlineRefs=prepareReader(parser)

export function prepareExtract(sourceText,{source,folder}){
  const text=sourceText.trimEnd()
  if(!text.trim()||text.length>350000)throw new Error('请选择不超过 35 万字符的正文。')
  if(frontMatterRange(text)||/<a\s+id\s*=|\[@[a-z0-9]/i.test(text)||complete.test(text)||references.test(text))throw unsafe()
  if(!parseNoteDestination(source,'#test')||typeof folder!=='string'||folder&&folder.split('/').some(p=>!pathPart(p)))throw unsafe()
  const env={},tokens=parser.parse(text,env),offsets=starts(text),images=[],edits=[]
  const hasHeading=tokens.some(t=>t.type==='heading_open')
  const target=folder?folder+'/_split-preview.md':'_split-preview.md'
  for(const token of tokens){
    if(token.type!=='inline'||!token.map||!token.content.includes('['))continue
    const raw=inlineRefs(token.content,env)
    if(!raw.length)continue
    const first=offsets[token.map[0]],last=offsets[token.map[1]]??text.length
    const outer=text.slice(first,last),at=outer.indexOf(token.content)
    if(at<0||at!==outer.lastIndexOf(token.content))throw unsafe()
    for(const ref of raw){
      let href
      if(ref.image){
        if(/^(?:https?:\/\/)/i.test(ref.raw))continue
        const path=imageParts(source,ref.raw)
        href=relative(parent(target),path)
        images.push(ref.raw)
      }else{
        if(/^(?:https?:\/\/|mailto:)/i.test(ref.raw))continue
        if(ref.raw.startsWith('#')&&hasHeading)throw unsafe()
        const dest=parseNoteDestination(source,ref.raw)
        if(!dest)throw unsafe()
        href=headingHref(target,dest.file,dest.heading)
        // The unsaved placeholder is not the actual note path; avoid making a
        // target named like it an accidental self link.
        if(dest.file===target&&dest.heading)href=relative(parent(target),dest.file.split('/'))+'#'+encode(dest.heading)
      }
      edits.push({from:first+at+ref.from,to:first+at+ref.to,href})
    }
  }
  if(images.length>40)throw new Error('一次最多可拆出 40 张引用图片。')
  let result=text
  for(const edit of edits.sort((a,b)=>b.from-a.from))result=result.slice(0,edit.from)+edit.href+result.slice(edit.to)
  return {text:result+'\n',images:[...new Set(images)]}
}
export function sourceExtractRange(text,from,to){
  if(from>=to||to>text.length)throw new Error('请先选中正文。')
  const chosen=text.slice(from,to)
  if(!chosen.trim()||chosen.length>350000)throw new Error('请选择不超过 35 万字符的正文。')
  const start=text.lastIndexOf('\n',from-1)+1
  let end=text.indexOf('\n',to)
  if(end<0)end=text.length
  const partial=(from!==start||to!==end&&text[to-1]!=='\n')
  const offsets=starts(text),env={}
  // Large notes are already in lightweight mode; do not synchronously parse the
  // whole file to guess whether a selection may cut a block or reference.
  if(text.length>600000)throw new Error('这篇笔记过大，无法安全拆分选区。可以先把选中的段落复制到新笔记。')
  const tokens=verify.parse(text,env)
  if(partial&&(!/^[^\n[\]<>\\`*_#~^!=|$]+$/.test(text.slice(start,end))||chosen.includes('\n')))throw unsafe()
  if(env.references){
    for(const name of Object.keys(env.references)){
      if(chosen.toUpperCase().includes('['+name+']'))throw unsafe()
    }
  }
  for(const token of tokens){
    if(!token.map||token.type==='inline'||token.level!==0)continue
    const a=offsets[token.map[0]],b=offsets[token.map[1]]??text.length
    if(from>=b||to<=a)continue
    const cleanEnd=text[b-1]==='\n'?b-1:b
    if(from<=a&&to>=cleanEnd)continue
    if(partial&&token.type==='paragraph_open'&&a===start&&cleanEnd===end)continue
    throw unsafe()
  }
  return {text:chosen,from,to}
}
