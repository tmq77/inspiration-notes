import MarkdownIt from 'markdown-it'
import {fromMarkdown} from 'mdast-util-from-markdown'
import {gfm} from 'micromark-extension-gfm'
import {gfmFromMarkdown} from 'mdast-util-gfm'
import {markdownMath} from './math-markdown.mjs'
import {documentBlocks,headingChoices} from './document-blocks.mjs'
import {parseNoteDestination,headingHref} from './note-navigation.mjs'
import {remarkInkTree} from './inline-ink-model.mjs'
import {isStableHeadingId} from './stable-anchors.mjs'

export const transclusionTitle='inspiration:include'
const MAX_SOURCE=1_200_000,MAX_SECTION=150_000,MAX_TOTAL=350_000,MAX_REFS=24
const parser=new MarkdownIt({html:false}).use(markdownMath).use(documentBlocks)
const ast=text=>fromMarkdown(text,{extensions:[gfm()],mdastExtensions:[gfmFromMarkdown()]})
const quote=value=>encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())
const markerTitle=/\s+["']inspiration:include["']\s*\)$/
const plainLink=href=>'[来源]('+href+')'
const warningText={
  target:'目标不是当前项目内另一篇笔记的固定章节。',
  source:'找不到来源笔记，或暂时无法读取。',
  anchor:'固定锚点不存在或重复，请重新定位。',
  size:'引用内容过大，请选择更短的一节。',
  references:'这一节含有无法安全迁移的相对链接、脚注或引用定义。请先整理来源。',
  budget:'引用数量或显示容量超出本页限制。'
}
const markersEnabled=text=>typeof text==='string'&&text.length<=MAX_SOURCE&&text.includes(transclusionTitle)
export const hasTransclusions=text=>findTransclusions(text).length>0
export function makeTransclusion(from,to,id){
  const href=isStableHeadingId(id)&&typeof from==='string'&&typeof to==='string'&&!sameFile(from,to)&&headingHref(from,to,id)
  return href?'[引用正文]('+href+' "'+transclusionTitle+'")':null
}
function opaqueSpans(text){
  if(!text.includes('$$')&&!/^\uFEFF?---[ \t]*\r?\n/.test(text))return []
  const offsets=[0,...Array.from(text.matchAll(/\r\n|[\r\n]/g),m=>m.index+m[0].length)]
  return parser.parse(text,{}).filter(t=>t.type==='note_math_block'||t.type==='note_frontmatter')
    .map(t=>[offsets[t.map[0]],offsets[t.map[1]]??text.length])
}
function insideAny(spans,start,end){return spans.some(([lo,hi])=>start>=lo&&end<=hi)}
function markers(tree,text,opaque){
  const out=[]
  for(const block of tree.children){
    if(block.type!=='paragraph'||block.children.length!==1)continue
    const n=block.children[0]
    if(n.type!=='link'||n.title!==transclusionTitle||!n.position)continue
    const start=block.position.start.offset,end=block.position.end.offset
    const raw=text.slice(start,end)
    if(!markerTitle.test(raw)||/\r|\n/.test(raw)||insideAny(opaque,start,end))continue
    out.push({href:parser.normalizeLink(n.url),start,end,raw})
  }
  return out
}
export function findTransclusions(text){
  return markersEnabled(text)?markers(ast(text),text,opaqueSpans(text)):[]
}

function sameFile(from,to){return from.normalize('NFC').toLowerCase()===to.normalize('NFC').toLowerCase()}
const validPart=s=>Boolean(s)&&s!=='.'&&s!=='..'&&s.length<=255&&!/[<>:"/\\|?*\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)
const dir=path=>path.split('/').slice(0,-1)
function localHref(from,to,raw){
  if(/^(?:https?:\/\/|mailto:)/i.test(raw))return null
  if(!raw||/^(?:[a-z][a-z0-9+.-]*:|[/\\])/i.test(raw))throw Error('destination')
  const match=/^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(raw)
  if(!match)throw Error('destination')
  const [,path,query='',fragment='']=match
  if(!path&&!fragment)throw Error('destination')
  let stack=dir(from)
  if(!path)stack=from.split('/')
  else for(const segment of path.split('/')){
    const decoded=decodeURIComponent(segment)
    if(decoded==='..'){if(!stack.length)throw Error('outside');stack.pop()}
    else if(decoded!=='.'){if(!validPart(decoded))throw Error('path');stack.push(decoded)}
  }
  if(!stack.length)throw Error('project root')
  // Rebase fragment-only links against the source, not a heading inside the snapshot.
  if(!query&&fragment&&stack.join('/')===to)return '#'+quote(decodeURIComponent(fragment.slice(1)))
  const owner=dir(to)
  let n=0
  while(n<owner.length&&n<stack.length&&owner[n]===stack[n])n++
  const href=[...Array(owner.length-n).fill('..'),...stack.slice(n).map(quote)].join('/')
  if(!href)throw Error('empty')
  return (href.startsWith('../')?href:'./'+href)+(query?parser.normalizeLink(query).replace(/[()]/g,quote):'')+(fragment?'#'+quote(decodeURIComponent(fragment.slice(1))):'')
}
function destinationBounds(raw,url){
  // The leaf's AST offsets exclude surrounding syntax. Only accept a destination
  // whose complete optional title and closing delimiter span the end of that leaf.
  for(let x=raw.lastIndexOf('](');x>=0;x=x?raw.lastIndexOf('](',x-1):-1){
    let from=x+2
    while(/\s/.test(raw[from]??''))from++
    const dest=parser.helpers.parseLinkDestination(raw,from,raw.length)
    if(!dest.ok||parser.normalizeLink(dest.str)!==parser.normalizeLink(url))continue
    let boundary=dest.pos
    while(/\s/.test(raw[boundary]??''))boundary++
    if(boundary>dest.pos&&raw[boundary]!==')'){
      const title=parser.helpers.parseLinkTitle(raw,boundary,raw.length)
      if(!title.ok)continue
      boundary=title.pos
      while(/\s/.test(raw[boundary]??''))boundary++
    }
    if(boundary===raw.length-1&&raw[boundary]===')')return {from,to:dest.pos}
  }
  return null
}
function applyEdits(text,edits){
  const chunks=[]
  let cursor=0
  for(const {start,end,value} of edits.sort((a,b)=>a.start-b.start)){
    if(start<cursor)throw Error('overlapping Markdown destinations')
    chunks.push(text.slice(cursor,start),value)
    cursor=end
  }
  chunks.push(text.slice(cursor))
  return chunks.join('')
}
function rebase(text,from,to){
  const tree=ast(text),edits=[]
  if(text.includes('<mark data-note-ink=')||text.includes('<u>'))remarkInkTree(tree,{value:text})
  const opaque=opaqueSpans(text)
  const refs=markers(tree,text,opaque)
  const markersByStart=new Map(refs.map(item=>[item.start,item]))
  function visit(n){
    const start=n.position?.start.offset,end=n.position?.end.offset
    if(insideAny(opaque,start,end))return
    if(['footnoteReference','footnoteDefinition','linkReference','imageReference','definition'].includes(n.type))throw Error('reference')
    // Valid canonical inline inks contain only plain text and have no paths to rebase.
    if(n.type==='noteInk'||n.type==='noteUnderline')return
    if(n.type==='html'){
      const escaped=n.value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))
      edits.push({start,end,value:escaped});return
    }
    if(n.type==='text'&&/\[\^[^\]\n]+\]|\[@[a-z0-9]/i.test(n.value))throw Error('reference')
    if(n.type==='link'||n.type==='image'){
      const marker=n.type==='link'&&markersByStart.get(start)
      const href=localHref(from,to,n.url)
      if(marker){
        if(!href)throw Error('remote dynamic')
        edits.push({start,end,value:'[引用正文]('+href+')'})
        return
      }
      if(href!==null){
        const raw=text.slice(start,end)
        const where=destinationBounds(raw,n.url)
        if(!where)throw Error('position')
        edits.push({start:start+where.from,end:start+where.to,value:href})
      }
    }
    for(const child of n.children??[])visit(child)
  }
  visit(tree)
  return applyEdits(text,edits)
}

// The resolver is intentionally one level deep. A dynamic block inside the
// source is shown as a link, rather than ever recursively loading its content.
export async function resolveTransclusion({from,href,read}){
  const d=parseNoteDestination(from,href)
  const result={from,href,to:d?.file??null,id:d?.heading??null}
  const failure=reason=>({...result,ok:false,reason,message:warningText[reason]})
  if(!d||!isStableHeadingId(d.heading)||sameFile(from,d.file))return failure('target')
  let file
  try{file=await read(d.file)}catch{return failure('source')}
  const source=typeof file==='string'?file:file?.text
  if(typeof source!=='string')return failure('source')
  if(source.length>MAX_SOURCE)return failure('size')
  const tokens=parser.parse(source,{})
  const target=headingChoices(tokens).find(row=>row.anchor===d.heading)
  if(!target||tokens.filter(t=>t.type==='note_stable_anchor'&&t.content===d.heading).length!==1)return failure('anchor')
  const start=tokens.findIndex(t=>t.type==='heading_open'&&t.meta?.noteHeading===target)
  const rows=source.split(/\r\n|\n|\r/)
  let end=rows.length,omit=new Set()
  for(let i=start+1;i<tokens.length;i++){
    const t=tokens[i]
    if(t.type==='heading_open'&&t.level===0&&t.meta?.noteHeading?.depth<=target.depth){
      const preceding=tokens[i-1]
      end=preceding?.type==='note_stable_anchor'&&preceding.meta?.attached?preceding.map[0]:t.map[0]
      break
    }
    if(t.type==='note_stable_anchor')omit.add(t.map[0])
  }
  const section=rows.slice(target.line,end).filter((_,i)=>!omit.has(target.line+i)).join('\n').trimEnd()
  if(section.length>MAX_SECTION)return failure('size')
  try{
    const markdown=rebase(section,d.file,from)
    return {...result,ok:true,title:target.label,markdown}
  }catch{return failure('references')}
}
export function staticExcerpt(record){
  if(!record?.ok)return null
  const href=headingHref(record.from,record.to,record.id)
  return href?record.markdown.trimEnd()+'\n\n'+plainLink(href):null
}
function safeSource(record){
  const href=record.to&&isStableHeadingId(record.id)&&headingHref(record.from,record.to,record.id)
  return href?' '+plainLink(href):''
}
function brokenMarkdown(record){
  return '> **引用失效**：'+record.message+safeSource(record)
}
function readOnce(read){
  const files=new Map()
  return file=>{
    if(!files.has(file))files.set(file,Promise.resolve().then(()=>read(file)))
    return files.get(file)
  }
}
export async function expandTransclusions({from,text,read,onEdit}){
  const refs=findTransclusions(text)
  if(!refs.length)return text
  const load=readOnce(read),edits=[]
  let budget=MAX_TOTAL
  for(let n=0;n<refs.length;n++){
    const item=refs[n]
    const r=n<MAX_REFS&&budget>0?await resolveTransclusion({from,href:item.href,read:load}):null
    let value=r?.ok&&r.markdown.length<=budget?staticExcerpt(r):null
    if(value)budget-=value.length
    else value=brokenMarkdown(r&&!r.ok?r:{from,message:warningText.budget})
    const edit={...item,value}
    edits.push(edit)
    onEdit?.(edit)
  }
  return applyEdits(text,edits)
}

function el(tag,css,text){
  const node=document.createElement(tag)
  if(css)node.className=css
  if(text)node.textContent=text
  return node
}
function control(text,action,record){
  const b=el('button','note-transclusion-action',text)
  b.type='button';b.addEventListener('click',()=>action(record))
  return b
}
function removeDuplicateIds(node){
  for(const row of node.querySelectorAll('[id],[data-note-heading],[data-note-stable-heading]')){
    for(const attr of ['id','data-note-heading','data-note-stable-heading'])row.removeAttribute(attr)
  }
}
export function createTransclusions({read,render,open,repair,replace}){
  const states=new WeakMap()
  async function buildCard(card,record,{interactive=true}={}){
    card.replaceChildren()
    const cleanSource=record.to&&isStableHeadingId(record.id)&&headingHref(record.from,record.to,record.id)
    const bar=el('div','note-transclusion-bar')
    const badge=el('span','note-transclusion-label',record.ok?'动态引用':'引用失效')
    bar.append(badge)
    if(cleanSource){
      const a=el('a','note-transclusion-source',record.ok?'来源：'+record.to:'打开来源')
      a.href=cleanSource
      if(open)a.addEventListener('click',event=>{if(event.defaultPrevented)return;event.preventDefault();open(record)})
      bar.append(a)
    }
    if(interactive&&(!record.ok?repair:replace))bar.append(record.ok
      ?control('转为静态摘录',r=>replace(r,staticExcerpt(r)),record)
      :control('重新定位',repair,record))
    card.append(bar)
    if(record.ok){
      const body=el('div','note-transclusion-body')
      card.append(body)
      const done=render(body,record.markdown,record.from,record)
      removeDuplicateIds(body)
      if(done){await done;removeDuplicateIds(body)}
    }else{
      card.dataset.broken='true'
      card.append(el('p','note-transclusion-warning',record.message))
    }
    return card
  }
  async function decorate(root,{from,text,interactive=true,current=()=>true}){
    const old=states.get(root)
    const state={items:[]}
    states.set(root,state)
    if(old)for(const {card,paragraph} of old.items)if(card.parentElement===root)card.replaceWith(paragraph)
    if(!current())return []
    const markers=findTransclusions(text)
    if(!markers.length)return []
    // Match only paragraphs consisting of the marker link, never nested
    // blockquotes, lists, code fences, or mixed prose.
    const candidates=new Map()
    for(const p of root.children){
      if(p.tagName!=='P'||p.children.length!==1||p.children[0].tagName!=='A')continue
      const link=p.children[0]
      if(link.title!==transclusionTitle||p.textContent.trim()!==link.textContent.trim())continue
      const href=link.getAttribute('href')
      if(!href)continue
      if(!candidates.has(href))candidates.set(href,[])
      candidates.get(href).push(p)
    }
    for(const ref of markers.slice(0,MAX_REFS+1)){
      const paragraph=candidates.get(ref.href)?.shift()
      if(!paragraph)continue
      const card=el('section','note-transclusion')
      card.setAttribute('aria-label','引用正文')
      card.append(el('p','note-transclusion-loading','正在加载引用…'))
      paragraph.replaceWith(card)
      state.items.push({card,paragraph,ref})
    }
    const load=readOnce(read),results=[]
    let remaining=MAX_TOTAL
    for(const [i,{card,ref}] of state.items.entries()){
      let record={...ref,from,ok:false,message:warningText.budget,reason:'budget',to:null,id:null}
      if(i<MAX_REFS&&remaining>0){
        const result=await resolveTransclusion({from,href:ref.href,read:load})
        if(!result.ok||result.markdown.length<=remaining){
          if(result.ok)remaining-=result.markdown.length
          record={...ref,...result}
        }
      }
      if(states.get(root)!==state||!current()||!card.isConnected)return results
      try{await buildCard(card,record,{interactive})}
      catch{
        record={...record,ok:false,reason:'render',message:'引用暂时无法显示，请检查来源。'}
        if(states.get(root)!==state||!current()||!card.isConnected)return results
        await buildCard(card,record,{interactive})
      }
      results.push(record)
    }
    return results
  }
  return {decorate,buildCard}
}
