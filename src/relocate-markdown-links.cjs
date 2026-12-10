const path=require('node:path').posix
const MarkdownIt=require('markdown-it')
const {fromMarkdown}=require('mdast-util-from-markdown')
const {gfm}=require('micromark-extension-gfm')
const {gfmFromMarkdown}=require('mdast-util-gfm')
const parser=new MarkdownIt({html:false})
const options={extensions:[gfm()],mdastExtensions:[gfmFromMarkdown()]}
const fold=value=>process.platform==='win32'?value.toLowerCase():value
const same=(a,b)=>fold(a)===fold(b)
const quote=value=>encodeURIComponent(value).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())
const relative=(from,to)=>{
  const href=path.relative(path.dirname(from),to).split('/').map(quote).join('/')
  return href.startsWith('../')?href:'./'+href
}
function within(rel,move){return same(rel,move.rel)||(move.kind==='dir'&&fold(rel).startsWith(fold(move.rel)+'/'))}
function mapped(rel,move){return within(rel,move)?move.next+rel.slice(move.rel.length):rel}

// Resolve the old path before we even consider what could exist at the new
// location. Never interpret encoded slashes, remote, drive-relative, or absolute paths.
function localPath(from,url){
  if(typeof url!=='string'||!url||url.length>16000||/^(?:[a-z][a-z0-9+.-]*:|[\/\\#])/i.test(url))return null
  const mark=url.search(/[?#]/),rawPath=mark===-1?url:url.slice(0,mark)
  const stack=from.split('/').slice(0,-1)
  try{
    for(const segment of rawPath.split('/')){
      const part=decodeURIComponent(segment)
      if(part==='.')continue
      if(part==='..'){if(!stack.length)return null;stack.pop();continue}
      if(!part||part.length>255||/[<>:"/\\|?*\x00-\x1f]/.test(part)||/[. ]$/.test(part))return null
      stack.push(part)
    }
  }catch{return null}
  const rel=stack.join('/')
  return rel&&rel.length<=4096?{rel,rawPath,query:mark!==-1&&url[mark]==='?',fragment:mark!==-1&&url[mark]==='#'}:null
}
function definitionStart(raw){
  for(let i=1;i+1<raw.length;i++){
    if(raw[i]==='\\'){i++;continue}
    if(raw[i]===']'&&raw[i+1]===':')return i+2
  }
  return -1
}
function skipWhitespace(raw,i){while(i<raw.length&&/[ \t\r\n]/.test(raw[i]))i++;return i}
function destination(raw,node,def){
  function at(initial){
    const from=skipWhitespace(raw,initial)
    const target=parser.helpers.parseLinkDestination(raw,from,raw.length)
    if(!target.ok||target.str!==node.url)return null
    let after=skipWhitespace(raw,target.pos),title=null
    if(after>target.pos&&after<raw.length&&raw[after]!==')'){
      const read=parser.helpers.parseLinkTitle(raw,after,raw.length)
      if(!read.ok)return null
      title=read.str
      after=skipWhitespace(raw,read.pos)
    }
    if(title!==node.title)return null
    if(def?after!==raw.length:after!==raw.length-1||raw[after]!==')')return null
    const angle=raw[from]==='<'
    return {start:from+(angle?1:0),end:target.pos-(angle?1:0)}
  }
  if(def){
    const i=definitionStart(raw)
    return i<0?null:at(i)
  }
  // A child image or a title can itself contain "](". Tail validation plus
  // matching the parsed title narrows this to the parent link's destination.
  for(let i=raw.lastIndexOf(']('),tries=0;i>=0&&tries<32;i=i?raw.lastIndexOf('](',i-1):-1,tries++){
    const found=at(i+2)
    if(found)return found
  }
  return null
}
function rawFragment(raw,resolved){
  if(!resolved.fragment)return ''
  const i=raw.indexOf('#')
  if(i<0)return null
  let start=i
  if(parser.utils.unescapeAll(raw.slice(0,start))!==resolved.rawPath){
    if(raw[start-1]!=='\\'||parser.utils.unescapeAll(raw.slice(0,--start))!==resolved.rawPath)return null
  }
  // Write only the path. The fragment can contain its original Markdown
  // escaping, percent casing, or HTML entity spelling.
  return raw.slice(start)
}
function frontMatterEnd(text){
  const open=/^---[ \t]*\r?\n/.exec(text)
  if(!open)return 0
  // Same mapping-shaped header and bounds as the renderer. A horizontal
  // rule followed by ordinary Markdown must not hide valid links.
  const limit=Math.min(text.length,32768)
  let start=open[0].length,hasKey=false
  for(let line=1;start<=limit&&line<=250;line++){
    const newline=text.indexOf('\n',start),end=newline<0?text.length:newline
    if(end>limit)return 0
    const row=text.slice(start,end).replace(/\r$/,'')
    if(/^(?:---|\.\.\.)[ \t]*$/.test(row))return hasKey?(newline<0?end:end+1):0
    if(/^(?:[\p{L}\p{N}_][\p{L}\p{N}_ .-]*|"[^"]+"|'[^']+')[ \t]*:(?:[ \t]|$)/u.test(row))hasKey=true
    else if(!/^[ \t]*(?:#.*)?$/.test(row)&&(!hasKey||!/^[ \t]+\S/.test(row)))return 0
    if(newline<0)break
    start=end+1
  }
  return 0
}
function blocks(text,header){
  const out=header?[[0,header]]:[]
  // Same standalone display-math fence rule as the renderer, parsed after
  // fences so ordinary dollar signs inside a code example are not paired.
  if(text.includes('$$')){
    const offsets=[0,...Array.from(text.matchAll(/\r\n|[\r\n]/g),m=>m.index+m[0].length)]
    for(const node of parser.parse(text,{})){
      if(node.type==='move_math_block')out.push([offsets[node.map[0]],offsets[node.map[1]]??text.length])
    }
  }
  return out
}
parser.block.ruler.after('fence','move_math_block',(state,start,end,silent)=>{
  if(state.sCount[start]-state.blkIndent>=4)return false
  const row=i=>state.src.slice(state.bMarks[i]+state.tShift[i],state.eMarks[i]).trimEnd()
  if(row(start)!=='$$')return false
  let close=start+1
  while(close<end&&state.sCount[close]>=state.blkIndent&&row(close)!=='$$')close++
  if(close>=end||row(close)!=='$$'||close===start+1||state.sCount[close]<state.blkIndent)return false
  if(!silent){
    const node=state.push('move_math_block','div',0)
    node.block=true;node.map=[start,close+1]
    state.line=close+1
  }
  return true
},{alt:['paragraph','reference','blockquote','list']})
function inlineMath(text){
  const out=[]
  if(text.includes('$')){
    const math=/(?<![\\$])\$(?![\s$])[^\r\n$]*?[^\s$\\]\$(?![\d$])/g
    for(const m of text.matchAll(math))out.push([m.index,m.index+m[0].length])
  }
  return out
}
function mask(text,spans){
  const parts=[]
  let cursor=0
  for(const [a,b] of spans.sort((x,y)=>x[0]-y[0])){
    if(b<=cursor)continue
    const from=Math.max(a,cursor)
    parts.push(text.slice(cursor,from),text.slice(from,b).replace(/[^\r\n]/g,' '))
    cursor=b
  }
  return parts.join('')+text.slice(cursor)
}
function contained(spans,start,end){
  let left=0,right=spans.length
  while(left<right){
    const i=(left+right)>>1
    if(spans[i][0]>start)right=i
    else left=i+1
  }
  return left>0&&end<=spans[left-1][1]
}
async function planLinks(text,from,move,resolve){
  // mdast excludes a leading BOM from its counted offsets.
  const bom=text[0]==='\ufeff'?'\ufeff':''
  if(bom)text=text.slice(1)
  const header=frontMatterEnd(text)
  const withoutHeader=header?mask(text,[[0,header]]):text
  const syntaxText=mask(text,blocks(withoutHeader,header))
  const formulas=inlineMath(syntaxText),edits=[],skips=new Set(),definitions=new Map(),references=[],links=[]
  const newFrom=mapped(from,move)
  const nodes=[fromMarkdown(syntaxText,options)]
  while(nodes.length){
    const node=nodes.pop(),start=node.position?.start.offset,end=node.position?.end.offset
    if(node.type!=='root'&&Number.isInteger(start)&&contained(formulas,start,end))continue
    if(node.type==='link'||node.type==='image')links.push(node)
    if(node.type==='linkReference'||node.type==='imageReference')references.push(node.identifier)
    if(node.type==='definition'&&!definitions.has(node.identifier))definitions.set(node.identifier,node)
    if(node.type==='html')for(const m of node.value.matchAll(/\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
      const destination=m[1]??m[2]??m[3],target=localPath(from,destination)
      if(target&&!same(localPath(newFrom,destination)?.rel??'',mapped(target.rel,move)))skips.add('HTML 路径不自动改写')
    }
    if(node.children)for(let i=node.children.length-1;i>=0;i--)nodes.push(node.children[i])
  }
  for(const ref of new Set(references))if(definitions.has(ref))links.push(definitions.get(ref))
  for(const node of links){
    const dest=localPath(from,node.url)
    if(!dest)continue
    if(same(from,newFrom)&&!within(dest.rel,move))continue
    // Nothing changes when both endpoints moved together with the same
    // relative spelling. This also preserves byte-identical valid references.
    const intended=mapped(dest.rel,move),uncorrected=localPath(newFrom,node.url)
    if(uncorrected&&same(uncorrected.rel,intended))continue
    if(dest.query){skips.add('含查询参数的本地路径未改写');continue}
    const target=await resolve(dest.rel)
    if(!target){skips.add('某些本地链接的目标不存在或不在项目内');continue}
    const actual=mapped(target.rel,move)
    if(uncorrected&&same(uncorrected.rel,actual))continue
    const start=node.position.start.offset,end=node.position.end.offset
    const raw=text.slice(start,end),bounds=destination(raw,node,node.type==='definition')
    const fragment=bounds&&rawFragment(raw.slice(bounds.start,bounds.end),dest)
    if(!bounds||fragment===null){skips.add('某些 Markdown 链接格式无法安全改写');continue}
    edits.push({start:start+bounds.start,end:start+bounds.end,value:relative(newFrom,actual)+fragment,target,actual})
  }
  let cursor=0,result=bom
  for(const edit of edits.sort((a,b)=>a.start-b.start)){
    if(edit.start<cursor)return {skipped:['链接范围重叠，未改写此笔记'],edits:[]}
    result+=text.slice(cursor,edit.start)+edit.value
    cursor=edit.end
  }
  return {text:result+text.slice(cursor),edits,skipped:[...skips]}
}
module.exports={within,mapped,planLinks}
