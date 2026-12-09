const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {randomUUID,createHash}=require('node:crypto')
const {TextDecoder}=require('node:util')

const DIR='.inspiration'
const BIB=DIR+'/references.bib'
const MAX_BYTES=2*1024*1024
const MAX_ENTRIES=4000
const keyPattern=/^[A-Za-z0-9_][A-Za-z0-9_.:+/-]{0,159}$/
const typePattern=/^[a-z][a-z0-9_-]{0,35}$/
const reservedTypes=new Set(['comment','preamble','string'])
const names=['author','title','year','journal','booktitle','publisher','doi','volume','number','pages']
const editable=['author','title','year','journal','volume','number','pages']
const error=(code,message)=>Object.assign(new Error(message),{code})
const conflict=message=>error('CONFLICT',message||'文献库已被外部修改，未写入。')
const invalid=message=>error('INVALID',message)
const failSize=()=>error('LIMIT','BibTeX 文献库最多支持 2 MiB、4000 条记录。')
const hasOwn=(a,b)=>Object.prototype.hasOwnProperty.call(a,b)

const clean=value=>value
  .replace(/\\textbackslash\s*\{\}/g,'\x00')
  .replace(/\\([&%$#_{}])/g,(_m,c)=>({ '{':'\x01','}':'\x02' })[c]??c)
  .replace(/\\(['"\x60^~=])\s*\{?\s*([A-Za-z])\s*\}?/g,(_m,a,c)=>(c+({'\x60':'\u0300',"'":'\u0301','^':'\u0302','~':'\u0303','=':'\u0304','"':'\u0308'})[a]).normalize('NFC'))
  .replace(/[{}]/g,'')
  .replace(/\x00/g,'\\').replace(/\x01/g,'{').replace(/\x02/g,'}')
  .replace(/\s+/g,' ').trim()
const escape=value=>value.replace(/[\\{}%$#&_]/g,c=>c==='\\'?'\\textbackslash{}':'\\'+c)
const same=(a,b)=>a?.dev===b?.dev&&a?.ino===b?.ino&&a?.size===b?.size&&a?.mtimeMs===b?.mtimeMs

function parseBibtex(source){
  if(source.includes('\0'))throw invalid('BibTeX 文件含无效字符。')
  let i=0
  const entries=[]
  const macros=new Map('January February March April May June July August September October November December'.split(' ').map(m=>[m.slice(0,3).toLowerCase(),m]))
  const syntax=()=>invalid('无法解析 BibTeX：第 '+(1+(source.slice(0,i).match(/\n/g)||[]).length)+' 行格式不完整。原文献库未修改。')
  function space(){
    while(i<source.length){
      if(/\s/.test(source[i])){i++;continue}
      if(source[i]!=='%')break
      const next=source.indexOf('\n',i+1)
      i=next<0?source.length:next+1
    }
  }
  function word(){
    const start=i
    while(i<source.length&&/[A-Za-z0-9_.:+/-]/.test(source[i]))i++
    return source.slice(start,i)
  }
  function balanced(open,close){
    let depth=0,outStart=i
    while(i<source.length){
      const c=source[i++]
      if(c==='\\'){if(i<source.length)i++;continue}
      if(c===close&&depth===0)return source.slice(outStart,i-1)
      if(c===open)depth++
      if(c===close)depth--
      if(depth>80)throw invalid('BibTeX 的括号层级过深。')
    }
    throw syntax()
  }
  function quoted(){
    let depth=0,start=i
    while(i<source.length){
      const c=source[i++]
      if(c==='\\'){if(i<source.length)i++;continue}
      if(c==='"'&&depth===0)return source.slice(start,i-1)
      if(c==='{')depth++
      if(c==='}'&&depth>0)depth--
      if(depth>80)throw invalid('BibTeX 的括号层级过深。')
    }
    throw syntax()
  }
  let valueEnd=0
  function value(){
    const chunks=[]
    while(i<source.length){
      space()
      if(source[i]==='{'){i++;chunks.push(balanced('{','}'))}
      else if(source[i]==='"'){i++;chunks.push(quoted())}
      else{
        const key=word()
        if(!key)throw syntax()
        chunks.push(macros.get(key.toLowerCase())??key)
      }
      valueEnd=i
      space()
      if(source[i]!=='#')return chunks.join('')
      i++
    }
    throw syntax()
  }
  function field(){
    space();const name=word().toLowerCase()
    if(!typePattern.test(name))throw syntax()
    space();if(source[i++]!=='=')throw syntax()
    space();const start=i
    return [name,value(),start,valueEnd]
  }

  while(i<source.length){
    space()
    if(source[i]!=='@'){i++;continue}
    i++;const type=word().toLowerCase()
    space()
    const open=source[i++],close=open==='{'?'}':open==='('?')':''
    if(!typePattern.test(type)||!close)throw syntax()
    if(type==='comment'){balanced(open,close);continue}
    if(type==='preamble'){
      value();if(source[i++]!==close)throw syntax()
      continue
    }
    if(type==='string'){
      const [k,v]=field()
      if(source[i]===','){i++;space()}
      if(source[i++]!==close)throw syntax()
      macros.set(k,v);continue
    }
    space()
    const key=word()
    if(!keyPattern.test(key))throw invalid('BibTeX 引用键无效或过长：'+key.slice(0,160))
    let insertAt=i,trailingComma=false
    space()
    const fields=Object.create(null), locations=Object.create(null)
    while(source[i]===','){
      i++;const commaEnd=i;space()
      if(source[i]===close){insertAt=commaEnd;trailingComma=true;break}
      const [k,v,start,end]=field()
      insertAt=end
      if(!hasOwn(fields,k)){fields[k]=v;locations[k]={start,end}}
    }
    if(source[i++]!==close)throw syntax()
    entries.push({key,type,fields,locations,insertAt,trailingComma})
    if(entries.length>MAX_ENTRIES)throw failSize()
  }
  return entries
}

function newEntry(raw){
  if(!raw||!keyPattern.test(raw.key)||typeof raw.key!=='string')throw invalid('引用键请用英文字母、数字、下划线、点、冒号、加号、连字符或斜线。')
  const type=raw.type==='book'?'book':'misc'
  const fields=Object.create(null)
  for(const name of names){
    if(raw[name]!=null&&typeof raw[name]!=='string')throw invalid('文献信息格式不正确。')
    const value=(raw[name]||'').replace(/\s+/g,' ').trim()
    if(value.length>(name==='year'?16:2048)||/[\u0000-\u001f]/.test(value))throw invalid('文献信息过长或包含无效字符。')
    if(value)fields[name]=escape(value)
  }
  if(!fields.title||!fields.author||!fields.year)throw invalid('请填写作者、标题和年份。')
  return {type,key:raw.key,fields}
}
const summary=(record,revision)=>{
  const result={type:record.type,key:record.key,revision}
  for(const name of names){
    if(hasOwn(record.fields,name)){
      const value=clean(record.fields[name]).slice(0,2048)
      if(value)result[name]=value
    }
  }
  if(!hasOwn(record.fields,'journal')&&record.fields.journaltitle)result.journal=clean(record.fields.journaltitle).slice(0,2048)
  if(!hasOwn(record.fields,'year')&&record.fields.date)result.year=/^(\d{4})(?:$|[-/])/.exec(clean(record.fields.date))?.[1]
  return result
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const summaries=({entries,bytes})=>{
  const revision=digest(bytes)
  return entries.map(e=>summary(e,revision))
}
function serialize({key,type,fields}){
  // Fields retain BibTeX groups and commands; resolve strings on import so
  // concatenation does not depend on definitions in the file that was picked.
  return '@'+(reservedTypes.has(type)?'misc':type)+'{'+key+',\n'+
    Object.entries(fields).map(([k,v])=>'  '+k+' = {'+v+'},\n').join('')+'}\n'
}
async function readBound(file,{noFollow=false}={}){
  const realHandle=await fs.open(file,constants.O_RDONLY|(constants.O_NONBLOCK||0)|(noFollow?(constants.O_NOFOLLOW||0):0))
  try{
    const stat=await realHandle.stat()
    if(!stat.isFile())throw invalid('文献库不是普通文件。')
    if(stat.size>MAX_BYTES)throw failSize()
    const buffer=Buffer.alloc(stat.size+1)
    let size=0
    while(size<buffer.length){
      const {bytesRead}=await realHandle.read(buffer,size,buffer.length-size,size)
      if(!bytesRead)break
      size+=bytesRead
    }
    if(size!==stat.size||!same(stat,await realHandle.stat()))throw conflict()
    const bytes=buffer.subarray(0,size)
    let text
    try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)}
    catch{throw error('ENCODING','BibTeX 导入仅支持 UTF-8。')}
    return {text,bytes,stat}
  }finally{await realHandle.close()}
}
async function library(workspace,id){
  const root=await workspace.resolve(id,'','dir')
  try{
    const file=await workspace.resolve(id,BIB,'file',{templates:true})
    const current=await readBound(file,{noFollow:true})
    if(!same(current.stat,await fs.lstat(await workspace.resolve(id,BIB,'file',{templates:true}))))throw conflict()
    const unique=new Map()
    for(const e of parseBibtex(current.text))if(!unique.has(e.key))unique.set(e.key,e)
    return {...current,root,entries:[...unique.values()],file}
  }catch(err){
    if(err.code!=='ENOENT')throw err
    return {entries:[],bytes:Buffer.alloc(0),root,file:null}
  }
}
async function append(workspace,id,before,entries){
  if(!entries.length)return
  if(before.entries.length+entries.length>MAX_ENTRIES)throw failSize()
  const original=before.bytes
  const addon=Buffer.from((original.length?'\n\n':'')+entries.map(serialize).join('\n'))
  const output=Buffer.concat([original,addon])
  if(output.length>MAX_BYTES)throw failSize()
  // Ensure all imported payloads (including alternate quoted source forms)
  // can be re-read before any update becomes visible.
  const check=new TextDecoder('utf-8',{fatal:true}).decode(output)
  const parsed=parseBibtex(check)
  if(entries.some(e=>!parsed.some(p=>p.key===e.key)))throw invalid('BibTeX 条目无法无损写入，原文献库未修改。')

  if(!before.file){
    await fs.mkdir(path.join(before.root,DIR)).catch(err=>{if(err.code!=='EEXIST')throw err})
    const dir=await workspace.resolve(id,DIR,'dir',{templates:true})
    await workspace.writeNew(dir,path.basename(BIB),output)
    return
  }
  await replaceLibrary(workspace,id,before,output)
}
async function replaceLibrary(workspace,id,before,output){
  const dir=await workspace.resolve(id,DIR,'dir',{templates:true})
  const tmp=path.join(dir,'.reference-'+randomUUID()+'.tmp')
  try{
    await fs.writeFile(tmp,output,{flag:'wx'})
    const current=await library(workspace,id)
    if(!current.file||!same(before.stat,current.stat)||!before.bytes.equals(current.bytes))throw conflict()
    await fs.rename(tmp,current.file)
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
}

function registerCitationActions(handle,{workspace,pickBib}){
  handle('citationList',id=>workspace.run(async()=> summaries(await library(workspace,id))))
  handle('citationAdd',(id,raw)=>workspace.run(async()=>{
    const fresh=newEntry(raw),before=await library(workspace,id)
    if(before.entries.some(e=>e.key===fresh.key))throw conflict('已存在同名引用键，原条目未替换。')
    await append(workspace,id,before,[fresh])
    return summaries(await library(workspace,id))
  }))
  handle('citationUpdate',(id,edit)=>workspace.run(async()=>{
    const {key,revision,changes}=edit??{}
    if(typeof key!=='string'||!keyPattern.test(key)||typeof revision!=='string'||!/^[a-f0-9]{64}$/.test(revision)||
      !changes||typeof changes!=='object'||Array.isArray(changes)||Object.keys(changes).some(k=>!editable.includes(k)))
      throw invalid('只能修改文献信息，不能改变引用键。')
    const before=await library(workspace,id)
    const row=before.entries.find(e=>e.key===key)
    if(!row||digest(before.bytes)!==revision)throw conflict('文献库已经变化，请关闭后重新打开条目再编辑。')
    const newFields=[],patches=[],shown=summary(row,revision)
    const newline=before.text.includes('\r\n')?'\r\n':'\n'
    for(const [name,value] of Object.entries(changes)){
      if(typeof value!=='string'||/[\u0000-\u001f]/.test(value)||value.length>(name==='year'?16:2048))
        throw invalid('文献信息过长或包含无效字符。')
      const trimmed=value.trim()
      if(trimmed===(shown[name]??''))continue
      const encoded='{'+escape(trimmed)+'}',location=row.locations[name]
      if(location)patches.push({...location,encoded})
      else newFields.push(name+' = '+encoded)
    }
    if(newFields.length){
      const i=row.insertAt
      const encoded=(row.trailingComma?'':',')+newline+'  '+newFields.join(','+newline+'  ')+(row.trailingComma?',':'')
      patches.push({start:i,end:i,encoded})
    }
    if(!patches.length)return summaries(before)
    let text=before.text
    for(const {start,end,encoded} of patches.sort((a,b)=>b.start-a.start))
      text=text.slice(0,start)+encoded+text.slice(end)
    const output=Buffer.from(text)
    if(output.length>MAX_BYTES)throw failSize()
    if(!parseBibtex(text).some(e=>e.key===key))throw invalid('此文献无法更新，原文献库未修改。')
    await replaceLibrary(workspace,id,before,output)
    return summaries(await library(workspace,id))
  }))
  handle('citationImport',async id=>{
    await workspace.resolve(id,'','dir')
    const picked=await pickBib()
    if(!picked)return null
    if(!path.isAbsolute(picked)||!/^\.bib$/i.test(path.extname(picked)))throw invalid('请选择一个 .bib 文件。')
    const {text}=await readBound(picked)
    const incoming=parseBibtex(text)
    if(!incoming.length)throw invalid('文件里没有可导入的 BibTeX 文献记录。')
    return workspace.run(async()=>{
      const before=await library(workspace,id),seen=new Set(before.entries.map(e=>e.key)),skipped=[],added=[]
      for(const e of incoming){
        if(seen.has(e.key))skipped.push(e.key)
        else{seen.add(e.key);added.push(e)}
      }
      await append(workspace,id,before,added)
      return {entries:summaries(await library(workspace,id)),added:added.length,skipped}
    })
  })
}
module.exports={registerCitationActions,parseBibtex}
