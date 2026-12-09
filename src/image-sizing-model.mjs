import {fromMarkdown} from 'mdast-util-from-markdown'
import {gfmFromMarkdown} from 'mdast-util-gfm'
import {gfm} from 'micromark-extension-gfm'

const marker=/^(?:([\s\S]*)\|(\d+\.\d{2})|(\d+\.\d+))$/
const limits=n=>Math.min(100,Math.max(10,Math.round(n)))
const syntax={extensions:[gfm()],mdastExtensions:[gfmFromMarkdown()]}

function ratioMatch(alt){
  const m=marker.exec(alt??'')
  return m&&Number.isFinite(Number(m[2]??m[3]))&&Number(m[2]??m[3])>0?m:null
}
export function imageAltSize(alt){
  const m=ratioMatch(alt)
  return m?{alt:m[1]??'',size:limits(100*Number(m[2]??m[3]))}:{alt:alt??'',size:100}
}
export function sizedImageAlt(alt,size){
  const value=(limits(size)/100).toFixed(2)
  if(size===100)return ratioMatch(alt)?alt+'|1.00':alt
  return alt?alt+'|'+value:value
}

function asAlt(children){
  return (children??[]).map(t=>{
    if(t.type==='image')return asAlt(t.children)
    if(t.type==='softbreak'||t.type==='hardbreak')return '\n'
    return ['text','text_special','code_inline'].includes(t.type)?t.content:''
  }).join('')
}
export function imageSizeToken(token){
  const m=ratioMatch(asAlt(token.children))
  if(!m)return
  const {alt,size}=imageAltSize(m[0])
  if(size!==100)token.attrSet('data-note-image-width',String(size))
  const plain=new token.constructor('text','',0)
  plain.content=alt
  token.children=[plain]
}

function walk(n,enter,table=false){
  table||=n.type==='table'
  enter(n,table)
  for(const child of n.children??[])walk(child,enter,table)
}
function endBracket(source,from,to){
  let depth=0
  // MDAST establishes the exact image span. Scan only its label for an editable
  // insertion point, preserving its original escaping and source bytes.
  for(let i=from;i<to;i++){
    const c=source[i]
    if(c==='\\'){i++;continue}
    if(c==='[')depth++
    if(c===']'&&!--depth)return i
  }
  return -1
}
export function imageSourceEntries(source){
  const tree=fromMarkdown(source,syntax),definitions=new Map(),images=[]
  walk(tree,n=>{
    if(n.type==='definition'&&!definitions.has(n.identifier))definitions.set(n.identifier,n)
  })
  walk(tree,(n,table)=>{
    if(n.type!=='image'&&n.type!=='imageReference')return
    const {start:{offset:from},end:{offset:to}}=n.position
    const labelEnd=endBracket(source,from+1,to)
    const target=n.type==='image'?n:definitions.get(n.identifier)
    if(!target)return
    const following=source[labelEnd+1]
    // Do not guess when a nested label tricks the local scanner: only edit a
    // bracket whose terminator matches the parser's exact image shape.
    const valid=labelEnd!==-1&&(n.type==='image'?following==='(':n.referenceType==='shortcut'?labelEnd+1===to:following==='[')
    images.push({...imageAltSize(n.alt),rawAlt:n.alt,from,to,labelEnd,valid,n,table,url:target.url,title:target.title??''})
  })
  return images
}
export function imageSizeChange(source,entry,size){
  if(!entry?.valid||!Number.isInteger(size)||size<10||size>100)return null
  const {from,to,labelEnd,n,table,rawAlt,alt}=entry
  const label=source.slice(from+2,labelEnd)
  const match=ratioMatch(rawAlt)
  let raw=label
  if(match){
    const ending=match[3]?/^(?:\d+\.\d+)$/ : /(?:\||&#(?:124|x7c);|&vert;)\d+\.\d{2}$/i
    const suffix=ending.exec(label)
    if(!suffix)return null // refuse unknown spellings rather than edit wrong bytes
    let from=suffix.index
    if(suffix[0][0]==='|'){
      let slashes=0
      while(label[from-slashes-1]==='\\')slashes++
      if(slashes%2)from--
    }
    raw=label.slice(0,from)
  }
  const encoded=sizedImageAlt(alt,size)
  let insert=encoded.startsWith(alt)&&encoded!==alt?raw+encoded.slice(alt.length).replace('|',table?'\\|':'|'):raw
  if(!alt&&encoded)insert=encoded
  if(n.referenceType==='shortcut'||n.referenceType==='collapsed'){
    if(insert===label)return null
    return {from:from+2,to,insert:insert+']['+label+']'}
  }
  return insert===label?null:{from:from+2,to:labelEnd,insert}
}
