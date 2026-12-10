import {fromMarkdown} from 'mdast-util-from-markdown'
import {gfm} from 'micromark-extension-gfm'
import {gfmFromMarkdown} from 'mdast-util-gfm'
import {isMarkdownComment} from './markdown-comments.mjs'
import {frontMatterRange} from './document-blocks.mjs'

const MAX_TEXT=125000,MAX_BLOCKS=4096,MAX_CHECKS=90,MAX_PROTECTED=36
const guardName='inspiration-guard-'
const protectedTypes=new Set(['definition','linkReference','imageReference'])
function protectedNode(node){
  if(node.type==='html')return !isMarkdownComment(node.value)
  if(protectedTypes.has(node.type))return true
  if(node.type==='text'&&/^\s*\[toc\]\s*$/im.test(node.value??''))return true
  return node.children?.some(protectedNode)??false
}
export function visualProtectedPlan(source,token,editorAccepts){
  if(typeof source!=='string'||source.length>MAX_TEXT||!/^[a-z0-9-]{1,65}$/i.test(token))return null
  const language=guardName+token
  if(source.includes(language))return null
  const first=frontMatterRange(source)?.to??0
  const spans=first?[{from:0,to:first-(source[first-1]==='\n'?1:0),protect:true}]:[]
  let root
  try{root=fromMarkdown(source.slice(first),{extensions:[gfm()],mdastExtensions:[gfmFromMarkdown()]})}
  catch{return null}
  if(root.children.length>MAX_BLOCKS)return null
  let editable=0,checked=0
  for(const node of root.children){
    const from=node.position?.start.offset+first,to=node.position?.end.offset+first
    if(!Number.isInteger(from)||!Number.isInteger(to)||from>=to||to>source.length)return null
    const raw=source.slice(from,to)
    let protect=protectedNode(node)
    if(!protect&&editorAccepts&&checked++<MAX_CHECKS){try{protect=!editorAccepts(raw)}catch{protect=true}}
    if(protect)spans.push({from,to,protect:true})
    else editable++
  }
  if(!editable||!spans.length||spans.length>MAX_PROTECTED)return null
  let out='',at=0
  const blocks=[]
  for(const {from,to} of spans){
    if(from<at)return null
    const prior=source.slice(source.lastIndexOf('\n',from-1)+1,from),after=source[to]
    if(!/^[ \t]{0,3}$/.test(prior)||after&&after!=='\n'&&!/^[ \t]*\n/.test(source.slice(to)))return null
    const raw=source.slice(from,to)
    const key=String(blocks.length)
    blocks.push({key,raw,span:{from,to}})
    out+=source.slice(at,from)+'```'+language+'\n'+key+'\n```'
    at=to
  }
  return {text:out+source.slice(at),language,blocks}
}
export function inflateProtectedVisual(source,plan){
  if(!plan)return source
  const exp=new RegExp('^(`{3,}|~{3,})'+plan.language+'[ \\t]*\\r?\\n(\\d+)\\r?\\n\\1([ \\t]*)(?=\\r?\\n|$)','gm')
  let seen=0
  const fail=()=>{throw new Error('必须保留原有的受保护 Markdown 区块。')}
  const result=source.replace(exp,(_f,_marker,key,tail)=>{
    const expected=plan.blocks[seen++]
    if(!expected||key!==expected.key)fail()
    return expected.raw+tail
  })
  if(seen!==plan.blocks.length||result.includes(plan.language))fail()
  return result
}
