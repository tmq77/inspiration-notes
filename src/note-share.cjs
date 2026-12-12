const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {pipeline}=require('node:stream/promises')
const {Writable}=require('node:stream')
const {TextDecoder}=require('node:util')
const {ZipFile}=require('yazl')
const MarkdownIt=require('markdown-it')
const {noReplace}=require('./no-replace.cjs')
const {portablePath}=require('./project-transfer.cjs')

const MiB=1024*1024,MAX_NOTE=8*MiB,MAX_IMAGE=6*MiB,MAX_BYTES=64*MiB,MAX_IMAGES=64,MAX_REFERENCES=2048
const imageTypes=new Set(['.png','.jpg','.jpeg','.gif','.webp','.bmp','.avif'])
const markdown=new MarkdownIt()
markdown.block.ruler.after('fence','share_ignore_math',(state,line,end,silent)=>{
  if(state.sCount[line]-state.blkIndent>=4)return false
  const at=n=>state.src.slice(state.bMarks[n]+state.tShift[n],state.eMarks[n]).trimEnd()
  if(at(line)!=='$$')return false
  let close=line+1
  while(close<end&&state.sCount[close]>=state.blkIndent&&at(close)!=='$$')close++
  if(close>=end||close===line+1||state.sCount[close]<state.blkIndent||at(close)!=='$$')return false
  if(silent)return true
  state.push('share_ignore_math','',0).map=[line,close+1]
  state.line=close+1
  return true
},{alt:['paragraph','reference','blockquote','list']})
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const error=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>error('INVALID','请重新选择要分享的笔记并预览。')
const changed=()=>error('CONFLICT','笔记或图片在预览后有变化，请重新预览。')
const exists=()=>error('EXISTS','已有同名文件，请选择新的 ZIP 文件名。')
const limited=()=>error('LIMIT','分享包超过容量限制（64 张图片或 64 MiB）。')
const hash=data=>createHash('sha256').update(data).digest('hex')
const inside=(root,file)=>{
  const rel=path.relative(root,file)
  return !rel||!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)
}
const safeSegments=rel=>!rel.split('/').some(x=>!x||x.startsWith('.'))
const stamp=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')
const statOptions={bigint:true}
let parser

function readParser(){
  parser??=Promise.all([import('mdast-util-from-markdown'),import('mdast-util-gfm'),import('micromark-extension-gfm')])
    .then(([{fromMarkdown},{gfmFromMarkdown},{gfm}])=>{
      const syntax={extensions:[gfm()],mdastExtensions:[gfmFromMarkdown()]}
      return source=>fromMarkdown(source,syntax)
    })
  return parser
}

async function readStable(workspace,id,rel,max){
  const file=await workspace.resolve(id,rel,'file')
  const prior=await fs.lstat(file,statOptions)
  if(!prior.isFile()||prior.nlink!==1n||prior.size>BigInt(max))throw limited()
  const extra=process.platform==='win32'?0:constants.O_NOFOLLOW|constants.O_NONBLOCK
  const handle=await fs.open(file,constants.O_RDONLY|extra)
  try{
    const token=stamp(prior)
    if(stamp(await handle.stat(statOptions))!==token)throw changed()
    const data=Buffer.alloc(Number(prior.size)+1)
    let got=0
    while(got<data.length){
      const {bytesRead}=await handle.read(data,got,data.length-got,got)
      if(!bytesRead)break
      got+=bytesRead
    }
    if(got!==Number(prior.size)||stamp(await handle.stat(statOptions))!==token||
      await workspace.resolve(id,rel,'file')!==file||stamp(await fs.lstat(file,statOptions))!==token)throw changed()
    return data.subarray(0,got)
  }finally{await handle.close()}
}

function detectedImage(data,ext){
  switch(ext){
    case '.png':return data.length>=24&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    case '.jpeg':
    case '.jpg':return data.length>=4&&data[0]===255&&data[1]===216&&data[2]===255
    case '.gif':return data.length>=13&&['GIF87a','GIF89a'].includes(data.toString('ascii',0,6))
    case '.webp':return data.length>=20&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'
    case '.bmp':return data.length>=26&&data.toString('ascii',0,2)==='BM'
    case '.avif':return data.length>=24&&data.toString('ascii',4,8)==='ftyp'&&
      ['avif','avis'].some(brand=>data.toString('ascii',8,12)===brand||data.subarray(16,Math.min(data.length,128)).includes(Buffer.from(brand)))
    default:return false
  }
}
function localDestination(rel,href){
  if(href.length>4096||/^[?#]/.test(href))return null
  const boundary=href.search(/[?#]/),rawPath=boundary===-1?href:href.slice(0,boundary)
  let piece
  try{piece=decodeURIComponent(rawPath)}catch{return null}
  if(!piece||piece.startsWith('/')||/[:\\?#\x00-\x1f\x7f]/.test(piece))return null
  const relative=path.posix.normalize(path.posix.join(path.posix.dirname(rel),piece))
  if(!safeSegments(relative))return null
  return {relative,suffix:boundary===-1?'':encodeURI(href.slice(boundary)).replace(/%25([0-9a-f]{2})/gi,'%$1').replace(/[()]/g,ch=>ch==='('? '%28':'%29')}
}
const external=href=>/^(?:https?:\/\/|\/\/|mailto:|tel:)/i.test(href)
const encoded=value=>encodeURIComponent(value).replace(/[()]/g,ch=>ch==='('? '%28':'%29')
function walk(root,enter){
  const queue=[root]
  while(queue.length){
    const node=queue.pop()
    enter(node)
    for(let i=(node.children?.length??0)-1;i>=0;i--)queue.push(node.children[i])
  }
}

function destinationBounds(raw,url,definition){
  const candidates=[]
  if(definition){
    const match=/^\[(?:\\[\s\S]|[^\]\\])+\]:\s*/.exec(raw)
    if(match)candidates.push(match[0].length)
  }else{
    for(let at=raw.lastIndexOf('](');at>=0;at=at?raw.lastIndexOf('](',at-1):-1)candidates.push(at+2)
  }
  for(let start of candidates){
    while(/\s/.test(raw[start]??''))start++
    // An AST destination may have formatting removed from its source spelling.
    // Edit only when the original spelling parses back to this same node URL.
    const dest=markdown.helpers.parseLinkDestination(raw,start,raw.length)
    if(!dest.ok||markdown.normalizeLink(dest.str)!==markdown.normalizeLink(url))continue
    let end=dest.pos
    while(/\s/.test(raw[end]??''))end++
    if(end>dest.pos&&end<raw.length&&raw[end]!==')'){
      const title=markdown.helpers.parseLinkTitle(raw,end,raw.length)
      if(!title.ok)continue
      end=title.pos
      while(/\s/.test(raw[end]??''))end++
    }
    if(definition?end===raw.length:end===raw.length-1&&raw[end]===')')return [start,dest.pos]
  }
  return null
}

function frontMatterEnd(source){
  const opening=/^\uFEFF?---[ \t]*\r?\n/.exec(source)
  if(!opening)return 0
  const rest=source.slice(opening[0].length,32768)
  const ending=/^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest)
  if(!ending)return 0
  const rows=rest.slice(0,ending.index).split(/\r?\n/)
  const yaml=/^(?:[\p{L}\p{N}_][\p{L}\p{N}_ .-]*|"[^"]+"|'[^']+')[ \t]*:(?:[ \t]|$)/u
  return rows.length<=250&&rows.some(row=>yaml.test(row))&&rows.every(row=>yaml.test(row)||/^[ \t]+\S|^[ \t]*(?:#.*)?$/.test(row))
    ?opening[0].length+ending.index+ending[0].length:0
}
function opaqueMath(source){
  if(!source.includes('$'))return ()=>false
  const spans=[]
  if(source.includes('$$')){
    const offsets=[0,...Array.from(source.matchAll(/\r\n|[\r\n]/g),match=>match.index+match[0].length)]
    for(const token of markdown.parse(source,{})){
      if(token.type==='share_ignore_math')spans.push([offsets[token.map[0]],offsets[token.map[1]]??source.length])
    }
  }
  // TeX is opaque. Check balanced, single-line delimiters so a label shaped
  // like a Markdown image inside a formula cannot add a file to the archive.
  for(const match of source.matchAll(/(?<![\x24\\])\$(?![\s\x24])[^\r\n\x24]*[^\s\x24\\]\$(?![\d\x24])/gu)){
    spans.push([match.index,match.index+match[0].length])
  }
  spans.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const merged=[]
  for(const span of spans){
    const last=merged.at(-1)
    if(last&&span[0]<=last[1])last[1]=Math.max(last[1],span[1])
    else merged.push(span)
  }
  return (start,end)=>{
    let lo=0,hi=merged.length
    while(lo<hi){
      const mid=(lo+hi)>>>1
      if(merged[mid][0]<=start)lo=mid+1
      else hi=mid
    }
    return lo>0&&end<=merged[lo-1][1]
  }
}

async function inventory(workspace,id,rel,base){
  if(typeof id!=='string'||typeof rel!=='string'||!safeSegments(rel)||!/\.md$/i.test(rel)||typeof base!=='string'||!/^[a-f0-9]{64}$/.test(base))throw invalid()
  const basename=path.posix.basename(rel)
  const noteName=portablePath(basename)[0]
  const raw=await readStable(workspace,id,rel,MAX_NOTE)
  if(hash(raw)!==base)throw changed()
  let source
  try{source=decoder.decode(raw)}catch{throw error('ENCODING','无法分享非 UTF-8 的 Markdown。')}
  const bodyOffset=frontMatterEnd(source)||(source.startsWith('\uFEFF')?1:0),body=source.slice(bodyOffset)
  const parse=await readParser()
  const ast=parse(body),definitions=new Map(),images=[],links=[],edits=new Map(),assets=new Map(),read=new Map()
  const math=opaqueMath(body)
  let omittedImages=0,omittedLinks=0,total=raw.length
  walk(ast,node=>{
    if(!node.position)return
    const {start:{offset:start},end:{offset:end}}=node.position
    if(math(start,end))return
    if(node.type==='definition'&&!definitions.has(node.identifier))definitions.set(node.identifier,node)
    else if(node.type==='image'||node.type==='imageReference')images.push(node)
    else if(node.type==='link'||node.type==='linkReference')links.push(node)
    else if(node.type==='html')omittedImages+=[...node.value.matchAll(/<img\b/gi)].length
    if(images.length+links.length+omittedImages>MAX_REFERENCES)throw limited()
  })
  const target=node=>node.type.endsWith('Reference')?definitions.get(node.identifier):node
  function position(node){
    const {start:{offset:start},end:{offset:end}}=node.position
    const bounds=destinationBounds(body.slice(start,end),node.url,node.type==='definition')
    return bounds&&bounds.map(offset=>bodyOffset+start+offset)
  }
  function patch(node,value,bounds=position(node)){
    if(!bounds)return false
    const [from,to]=bounds
    if(edits.has(from)&&edits.get(from).value!==value)return false
    edits.set(from,{from,to,value})
    return true
  }
  async function loadImage(relative,ext){
    let data
    try{data=await readStable(workspace,id,relative,MAX_IMAGE)}
    catch(e){
      if(e.code==='CONFLICT')throw e
      if(!['ENOENT','ENOTDIR','EACCES','EPERM','INVALID','LIMIT','ELOOP'].includes(e.code))throw e
    }
    return data&&detectedImage(data,ext)?{data,name:'assets/img-'+hash(data)+ext}:null
  }
  for(const image of images){
    const dest=target(image),where=dest&&localDestination(rel,dest.url)
    const ext=where&&path.posix.extname(where.relative).toLowerCase()
    if(!where||!imageTypes.has(ext)){omittedImages++;continue}
    const bounds=position(dest)
    if(!bounds){omittedImages++;continue}
    const cached=read.has(where.relative)
    const loaded=cached?null:await loadImage(where.relative,ext)
    if(!cached)read.set(where.relative,loaded?.name??null)
    const name=read.get(where.relative)
    if(!name||!patch(dest,'./'+name+where.suffix,bounds)){omittedImages++;continue}
    if(loaded&&!assets.has(name)){
      total+=loaded.data.length
      if(total>MAX_BYTES||assets.size>=MAX_IMAGES)throw limited()
      assets.set(name,loaded.data)
    }
  }
  for(const link of links){
    const dest=target(link)
    if(!dest||!dest.url||dest.url.startsWith('#')||external(dest.url))continue
    const where=localDestination(rel,dest.url)
    if(where){
      const equal=process.platform==='win32'?where.relative.toLowerCase()===rel.toLowerCase():where.relative===rel
      if(equal&&patch(dest,where.suffix.startsWith('#')?where.suffix:'./'+encoded(noteName)+where.suffix))continue
      const included=read.get(where.relative)
      if(included&&assets.has(included)&&patch(dest,'./'+included+where.suffix))continue
    }
    omittedLinks++
  }
  let last=0,size=0
  const fragments=[]
  for(const {from,to,value} of [...edits.values()].sort((a,b)=>a.from-b.from)){
    if(from<last)throw invalid()
    fragments.push(source.slice(last,from),value);last=to;size+=value.length
  }
  if(size>MAX_NOTE)throw limited()
  const note=Buffer.from(fragments.join('')+source.slice(last))
  if(note.length>2*MAX_NOTE||total-raw.length+note.length>MAX_BYTES)throw limited()
  const fingerprint=hash(JSON.stringify([base,hash(note),[...assets.keys()],omittedLinks,omittedImages]))
  return {noteName,note,assets,fingerprint,filename:noteName.replace(/\.md$/i,'')+'.zip',imageCount:assets.size,omittedLinks,omittedImages}
}

async function publish(plan,picked,privateRoot){
  if(typeof picked!=='string'||!path.isAbsolute(picked))throw invalid()
  const onlyZip=/\.zip$/i.test(picked)?picked:picked+'.zip'
  const parent=await fs.realpath(path.dirname(onlyZip)),parentStat=await fs.lstat(parent,statOptions)
  const filename=portablePath(path.basename(onlyZip))[0]
  const destination=path.join(parent,filename)
  if(privateRoot&&inside(await fs.realpath(privateRoot),destination))throw invalid()
  const present=await fs.lstat(destination).catch(e=>{if(e.code!=='ENOENT')throw e;return null})
  if(present)throw exists()
  const tmp=path.join(parent,'.inspiration-share-'+randomUUID()+'.tmp')
  const handle=await fs.open(tmp,'wx',0o600)
  const tmpStat=await handle.stat(statOptions)
  try{
    const zip=new ZipFile()
    const write=pipeline(zip.outputStream,new Writable({write(chunk,_encoding,done){handle.writeFile(chunk).then(()=>done(),done)}}))
    zip.addBuffer(plan.note,plan.noteName)
    for(const [name,bytes] of plan.assets)zip.addBuffer(bytes,name,{compress:false})
    zip.end()
    await write
    await handle.sync()
    const [after,tempAfter]=await Promise.all([fs.lstat(parent,statOptions),fs.lstat(tmp,statOptions)])
    if(parentStat.dev!==after.dev||parentStat.ino!==after.ino||await fs.realpath(parent)!==parent||
      tmpStat.dev!==tempAfter.dev||tmpStat.ino!==tempAfter.ino||!tempAfter.isFile())throw changed()
    await handle.close()
    try{await noReplace(tmp,destination)}
    catch(e){if(e.code==='EEXIST')throw exists();throw e}
    return filename
  }finally{
    await handle.close().catch(()=>{})
    const last=await fs.lstat(tmp,statOptions).catch(()=>null)
    if(last&&last.dev===tmpStat.dev&&last.ino===tmpStat.ino)await fs.unlink(tmp).catch(()=>{})
  }
}

function registerNoteShare(handle,{workspace,saveArchive,privateRoot}){
  let pending=null,busy=false
  async function exclusive(method){
    if(busy)throw invalid()
    busy=true
    try{return await method()}finally{busy=false}
  }
  handle('noteSharePreview',(id,rel,base)=>exclusive(async()=>{
    pending=null
    const {filename,imageCount,omittedLinks,omittedImages,fingerprint}=await inventory(workspace,id,rel,base)
    const token=randomUUID()
    pending={token,id,rel,base,fingerprint,expiresAt:Date.now()+10*60_000}
    return {token,filename,imageCount,omittedLinks,omittedImages}
  }))
  handle('noteShareCommit',token=>exclusive(async()=>{
    if(typeof token!=='string'||pending?.token!==token||Date.now()>pending.expiresAt)throw invalid()
    const {id,rel,base,fingerprint}=pending
    pending=null
    const picked=await saveArchive({title:'保存单篇笔记分享包',defaultPath:path.posix.basename(rel).replace(/\.md$/i,'')+'.zip',filters:[{name:'笔记分享 ZIP',extensions:['zip']}]})
    if(!picked)return null
    const plan=await inventory(workspace,id,rel,base)
    if(plan.fingerprint!==fingerprint)throw changed()
    const filename=await publish(plan,picked,privateRoot)
    return {filename,imageCount:plan.imageCount,omittedLinks:plan.omittedLinks,omittedImages:plan.omittedImages}
  }))
}
// The vault has already verified the image names, bytes and references.
// Never follow links in an orphaned draft or look up files in a new project.
async function publishDraftArchive({text,images},picked,privateRoot){
  const assets=new Map(images.map(image=>['assets/'+image.name,Buffer.from(image.data,'base64')]))
  const filename=await publish({noteName:'恢复的笔记.md',note:Buffer.from(text),assets},picked,privateRoot)
  return {filename,imageCount:assets.size}
}
module.exports={registerNoteShare,publishDraftArchive}
