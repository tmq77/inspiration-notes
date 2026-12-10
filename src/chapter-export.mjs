import {documentFootnoteDefinitions} from './document-blocks.mjs'
import {expandTransclusions} from './note-transclusion.mjs'

const lineOffsets=text=>{
  const offsets=[0]
  for(let i=0;i<text.length;i++)if(text[i]==='\n')offsets.push(i+1)
  return offsets
}

/** Outline lines are one-based; keep the exact occurrence and full-note fragments. */
export function planChapterExport({text,line,md}){
  if(!Number.isSafeInteger(line)||line<1||typeof text!=='string')return null
  const normalized=text.replace(/\r\n?/g,'\n')
  const env={},tokens=md.parse(normalized,env)
  const first=tokens.findIndex(t=>t.type==='heading_open'&&t.level===0&&t.map?.[0]===line-1)
  if(first<0||!tokens[first].meta?.noteHeading)return null
  const pinAt=i=>tokens[i-1]?.type==='note_stable_anchor'&&tokens[i-1].meta?.attached?tokens[i-1]:null
  const begin=pinAt(first)?.map[0]??line-1,chosen=tokens[first].meta.noteHeading
  let end=tokens.length,endLine=Infinity
  for(let i=first+1;i<tokens.length;i++){
    const t=tokens[i]
    if(t.type==='heading_open'&&t.level===0&&t.meta.noteHeading.depth<=chosen.depth){
      endLine=pinAt(i)?.map[0]??t.map[0]
      end=pinAt(i)?i-1:i
      break
    }
  }
  const starts=lineOffsets(normalized),offset=starts[begin]
  const headings=tokens.slice(first,end).filter(t=>t.type==='heading_open'&&t.map).map(t=>({
    row:t.meta.noteHeading,offset:starts[t.map[0]]-offset,line:t.map[0]-begin
  }))
  return {title:chosen.label,text:normalized.slice(offset,starts[endLine]??normalized.length),
    headings,references:env.references,footnotes:documentFootnoteDefinitions(env)}
}

export async function prepareChapterExport(plan,{from,read}={}){
  if(!plan)throw Error('这个标题已变动或不在普通正文中，请重新选择章节。')
  const edits=[]
  const text=read&&from?await expandTransclusions({from,text:plan.text,read,onEdit:edit=>edits.push(edit)}):plan.text
  let consumed=0,shift=0
  const lineCount=s=>(s.match(/\n/g)||[]).length
  const headings=new Map(plan.headings.map(item=>{
    while(consumed<edits.length&&edits[consumed].end<=item.offset){
      const {start,end,value}=edits[consumed++]
      shift+=lineCount(value)-lineCount(plan.text.slice(start,end))
    }
    return [item.line+shift,item.row]
  }))
  return {text,env:{references:Object.assign(Object.create(null),plan.references),
    chapterExport:{footnotes:plan.footnotes,headings}}}
}

/** Number nearest ancestors without inventing missing heading levels. */
export function headingNumbers(depths){
  let roots=0
  const stack=[]
  return depths.map(depth=>{
    while(stack.length&&stack.at(-1).depth>=depth)stack.pop()
    const parent=stack.at(-1)
    const number=parent?parent.number+'.'+(++parent.children):String(++roots)
    stack.push({depth,number,children:0})
    return number
  })
}
const attr='data-note-heading-number'
export function applyHeadingNumbers(root,enabled){
  for(const el of root.querySelectorAll('['+attr+']'))el.removeAttribute(attr)
  if(!enabled)return
  const headings=[...root.querySelectorAll(':is(h1,h2,h3,h4,h5,h6)[data-note-heading]')]
  const numbers=headingNumbers(headings.map(h=>Number(h.tagName.at(1))))
  const byHref=new Map(headings.map((h,i)=>['#'+h.id,numbers[i]]))
  for(let i=0;i<headings.length;i++)headings[i].setAttribute(attr,numbers[i])
  for(const el of root.querySelectorAll('.note-toc a[href]')){
    const number=byHref.get(el.getAttribute('href'))
    if(number)el.setAttribute(attr,number)
  }
}
