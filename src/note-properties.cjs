const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder,isDeepStrictEqual}=require('node:util')
const {load,CORE_SCHEMA}=require('js-yaml')
const {fileIdentity,stageNote}=require('./note-file.cjs')

const MAX_NOTE=8*1024*1024, MAX_HEADER=16384
const own=(obj,key)=>Object.hasOwn(obj,key)
const invalid=()=>failure('INVALID','日期必须有效，状态最多 80 个字符，标签最多 40 个且每个最多 48 个字符。')
const unsupported=()=>failure('UNSUPPORTED','无法安全修改这篇笔记的 YAML 属性。请检查源码；原文件未修改。')
const conflict=()=>failure('CONFLICT','笔记已被修改、移动或替换。关闭面板后重新打开再试。')
const unsafePath=()=>failure('INVALID','无法安全访问当前项目的笔记。')
const limited=()=>failure('LIMIT','笔记超出可修改的大小限制。')
function failure(code,message){return Object.assign(new Error(message),{code})}
const version=buf=>createHash('sha256').update(buf).digest('hex')
const newline=line=>line.match(/(?:\r\n|\n|\r)$/)?.[0]??''
const logical=line=>line.slice(0,line.length-newline(line).length)
// Exclude controls and actual unpaired surrogates; printable supplementary codepoints survive.
const unsafeText=/[\p{Cc}\p{Cs}\u2028\u2029]/u
function strictYaml(text){
  try{return load(text,{schema:CORE_SCHEMA,maxDepth:32,listener(event,state){
    if(event==='close'&&state.anchor!==null)throw unsupported()
  }})}
  catch{throw unsupported()}
}
function headerOf(text){
  const bom=text.startsWith('\ufeff')?'\ufeff':'', start=bom.length
  const prefix=text.slice(start,start+MAX_HEADER+1)
  const open=/^---[ \t]*(\r\n|\n|\r)/.exec(prefix)
  if(!open){
    if(/^---[ \t]*$/.test(prefix))throw unsupported()
    return {bom,eol:text.match(/\r\n|\n|\r/)?.[0]||'\n',meta:{},lines:[],body:text.slice(start),open:''}
  }
  const lines=prefix.match(/[^\r\n]*(?:\r\n|\n|\r|$)/g)
  const closing=lines.findIndex((line,i)=>i>0&&/^(?:---|\.\.\.)[ \t]*$/.test(logical(line)))
  if(closing<1)throw unsupported()
  const size=lines.slice(0,closing+1).join('').length
  if(Buffer.byteLength(prefix.slice(0,size))>MAX_HEADER)throw unsupported()
  const head=lines.slice(1,closing), raw=head.join('')
  if(/^[ \t]*\{/m.test(raw.split(/\r\n|\r|\n/).find(l=>l.trim()&&!l.trimStart().startsWith('#'))??''))throw unsupported()
  const parsed=strictYaml(raw)
  if(parsed==null&&head.some(x=>!/^\s*(?:#.*)?$/.test(logical(x))))throw unsupported()
  if(parsed!=null&&(typeof parsed!=='object'||Array.isArray(parsed)||['__proto__','constructor','prototype','<<'].some(k=>own(parsed,k))))throw unsupported()
  return {bom,eol:open[1],meta:parsed??{},lines:head,body:text.slice(start+size),open:lines[0],close:lines[closing]}
}

function splitComment(str){
  let quote='',token=false
  for(let i=0;i<str.length;i++){
    const c=str[i]
    if(quote){
      if(c==='\\'&&quote==='"'){i++;continue}
      if(c===quote){
        if(quote==="'"&&str[i+1]==="'"){i++;continue}
        quote=''
      }
    }else if(c==='#'&&(i===0||/[ \t]/.test(str[i-1]))){
      const value=str.slice(0,i).trimEnd()
      return [value,str.slice(value.length)]
    }else if(!token&&(c==="'"||c==='"')){
      quote=c;token=true
    }else if(c===','||c==='[')token=false
    else if(!/[ \t]/.test(c))token=true
  }
  const value=str.trimEnd()
  return [value,str.slice(value.length)]
}
function field(header,key){
  const pattern=new RegExp('^((?:'+key+'|"'+key+'"|\''+key+'\')[ \\t]*:)(?=$|[ \\t])')
  const index=header.lines.findIndex(line=>pattern.test(logical(line)))
  if(index<0)throw unsupported()
  const line=header.lines[index],head=pattern.exec(logical(line))[1]
  const [raw,suffix]=splitComment(logical(line).slice(head.length))
  return {index,line,head,raw,suffix,leading:raw.match(/^[ \t]+/)?.[0]??' '}
}
function dateValid(date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false
  const [y,m,d]=date.split('-').map(Number)
  const leap=y%4===0&&(y%100!==0||y%400===0)
  return y>0&&m>=1&&m<=12&&d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1]
}
function validate({date,status,tags}={}, fail=invalid){
  if(typeof date!=='string'||(date!==''&&!dateValid(date))||
    typeof status!=='string'||Array.from(status).length>80||unsafeText.test(status)||
    !Array.isArray(tags)||tags.length>40)throw fail()
  const unique=new Map()
  for(const value of tags){
    if(typeof value!=='string'||unsafeText.test(value))throw fail()
    const tag=value.trim()
    if(!tag||Array.from(tag).length>48)throw fail()
    const normalized=tag.normalize('NFKC').toLowerCase()
    if(!unique.has(normalized))unique.set(normalized,tag)
  }
  return {date,status,tags:[...unique.values()]}
}
function inspect(text){
  const header=headerOf(text),{meta}=header
  const found={},properties={date:'',status:'',tags:[]}
  for(const key of ['date','status']){
    if(!own(meta,key))continue
    const range=field(header,key)
    const raw=range.raw.trim()
    if(meta[key]!==null&&typeof meta[key]!=='string'||raw&&/^[|>&*!\[{]/.test(raw)||strictYaml(raw||'null')!==meta[key])throw unsupported()
    found[key]=range;properties[key]=meta[key]??''
  }
  if(own(meta,'tags')){
    if(!Array.isArray(meta.tags)||meta.tags.some(x=>typeof x!=='string'))throw unsupported()
    const range=field(header,'tags'), raw=range.raw.trim()
    const removed=[], items=[]
    if(raw){
      if(!/^\[.*\]$/.test(raw)||!isDeepStrictEqual(strictYaml(raw),meta.tags))throw unsupported()
    }else{
      for(let i=range.index+1;i<header.lines.length;i++){
        const line=header.lines[i],body=logical(line)
        if(/^\s*(?:#.*)?$/.test(body))continue
        const item=/^( *)-[ \t]+(.*)$/.exec(body)
        if(!item){if(/^\S/.test(body))break;throw unsupported()}
        const [val,suffix]=splitComment(item[2])
        if(!val||typeof strictYaml(val)!=='string')throw unsupported()
        removed.push([i,suffix.includes('#')?item[1]+suffix.trimStart()+newline(line):''])
        items.push(strictYaml(val))
      }
      if(!isDeepStrictEqual(items,meta.tags))throw unsupported()
    }
    found.tags={...range,removed};properties.tags=meta.tags
  }
  return {header,found,properties:validate(properties,unsupported)}
}
function readProperties(text){return inspect(text).properties}
function writeProperties(text,requested){
  if(!requested||typeof requested!=='object'||Array.isArray(requested))throw invalid()
  const properties=validate(requested)
  const before=inspect(text)
  const {header,found}=before
  const lines=header.lines.slice(), changed=[]
  for(const key of ['date','status','tags']){
    const value=properties[key]
    if(isDeepStrictEqual(before.properties[key],value))continue
    changed.push(key)
    const serialized=key==='tags'?'['+value.map(x=>JSON.stringify(x)).join(', ')+']':JSON.stringify(value)
    const range=found[key]
    if(!range){lines.push(key+': '+serialized+header.eol);continue}
    const tail=range.suffix.startsWith('#')?' '+range.suffix:range.suffix
    lines[range.index]=range.head+range.leading+serialized+tail+newline(range.line)
    for(const [index,replacement] of range.removed??[])lines[index]=replacement
  }
  if(!changed.length)return text
  const next=header.bom+(header.open||'---'+header.eol)+lines.join('')+(header.close??'---'+header.eol)+header.body
  const checked=inspect(next)
  if(!isDeepStrictEqual(checked.properties,properties)||checked.header.body!==header.body)throw unsupported()
  const other=meta=>Object.entries(meta).filter(([key])=>!changed.includes(key))
  if(!isDeepStrictEqual(other(header.meta),other(checked.header.meta)))throw unsupported()
  return next
}

const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':')
async function readRaw(workspace,id,rel){
  if(typeof rel!=='string'||!rel.toLowerCase().endsWith('.md'))throw unsafePath()
  const file=await workspace.resolve(id,rel,'file')
  const previous=await fs.lstat(file,{bigint:true})
  if(!previous.isFile()||previous.nlink!==1n)throw unsafePath()
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  try{
    const opened=await handle.stat({bigint:true})
    if(!opened.isFile()||opened.nlink!==1n||identity(opened)!==identity(previous)||
      await workspace.resolve(id,rel,'file')!==file)throw conflict()
    if(opened.size>BigInt(MAX_NOTE))throw limited()
    const contents=Buffer.allocUnsafe(Number(opened.size)+1)
    let size=0
    while(size<contents.length){
      const {bytesRead}=await handle.read(contents,size,contents.length-size,size)
      if(!bytesRead)break
      size+=bytesRead
    }
    const stamp=identity(opened)
    if(size!==Number(opened.size)||identity(await handle.stat({bigint:true}))!==stamp||
      identity(await fs.lstat(file,{bigint:true}))!==stamp)throw conflict()
    const bytes=contents.subarray(0,size)
    let text
    try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)}
    catch{throw failure('ENCODING','只支持 UTF-8 Markdown；原文件未修改。')}
    return {file,text,version:version(bytes),identity:fileIdentity(opened),mode:Number(opened.mode)&0o777,stamp}
  }finally{await handle.close()}
}
function registerNoteProperties(handle,{workspace}){
  handle('note-properties:read',async(id,rel)=>{
    const raw=await readRaw(workspace,id,rel)
    return {version:raw.version,identity:raw.identity,properties:readProperties(raw.text)}
  })
  handle('note-properties:write',(id,rel,base,requested,expectedIdentity)=>workspace.run(async()=>{
    if(typeof base!=='string'||!/^[a-f0-9]{64}$/.test(base))throw conflict()
    const read=()=>readRaw(workspace,id,rel).catch(e=>{if(e.code==='ENOENT')throw conflict();throw e})
    const old=await read()
    if(old.version!==base||(expectedIdentity!==undefined&&old.identity!==expectedIdentity))throw conflict()
    const next=writeProperties(old.text,requested)
    if(next===old.text)return {version:base,changed:false}
    const bytes=Buffer.from(next,'utf8')
    if(bytes.length>MAX_NOTE)throw limited()
    const tmp=path.join(path.dirname(old.file),'.inspiration-'+randomUUID()+'.tmp')
    try{
      await stageNote(tmp,bytes,old.mode)
      const current=await read()
      if(current.file!==old.file||current.stamp!==old.stamp||current.version!==base)throw conflict()
      await fs.rename(tmp,old.file)
    }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
    return {version:version(bytes),changed:true}
  }))
}
module.exports={registerNoteProperties,readProperties,writeProperties}
