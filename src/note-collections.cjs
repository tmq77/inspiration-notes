const fs=require('node:fs/promises')
const path=require('node:path')
const {constants}=require('node:fs')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder,isDeepStrictEqual}=require('node:util')
const yaml=require('js-yaml')
const DIR='.inspiration/views', HEAD=16384, MAX=8*1024*1024, LIMIT=1000
const uid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/
const validKey=/^(?!__proto__$|constructor$|prototype$)[\p{L}_][\p{L}\p{N}_-]{0,63}$/u
const err=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>err('INVALID','集合、字段或笔记路径无效。')
const unsupported=()=>err('UNSUPPORTED','此 YAML 格式不能在集合中安全修改，请打开原笔记编辑。')
const conflict=()=>err('CONFLICT','笔记已修改，请刷新后重试。')
const fileStamp=s=>[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(':')
function noteVersion({bytes,stamp}){
  // Use the scanned prefix plus filesystem version: folder scans read only bounded prefixes.
  // On save, replace additionally re-verifies all original bytes before renaming the new file.
  return createHash('sha256').update(stamp).update(bytes.subarray(0,HEAD)).digest('hex')
}
const utf8=bytes=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
const plain=value=>value&&Object.getPrototypeOf(value)===Object.prototype
const clean=(value,max)=>typeof value==='string'&&value.trim()&&value.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(value)?value.trim():null
function config({folder,name,fields,id,sort,filter}) {
  const label=clean(name,80)
  if(!uid.test(id)||typeof folder!=='string'||!label||!Array.isArray(fields)||fields.length>12) throw invalid()
  const seen=new Set()
  const columns=fields.map(field=>{
    const {key,type}=field??{}
    const title=clean(field?.label,60)
    if(typeof key!=='string'||!validKey.test(key)||seen.has(key)||!title||!['text','number','date','checkbox','list','status'].includes(type))throw invalid()
    seen.add(key)
    if(type!=='status')return {key,label:title,type}
    if(!Array.isArray(field.options)||field.options.length<1||field.options.length>16)throw invalid()
    const options=field.options.map(x=>clean(x,60))
    if(options.includes(null)||new Set(options).size!==options.length)throw invalid()
    return {key,label:title,type,options}
  })
  function setting(value,key){
    if(value==null)return null
    if(!plain(value)||value.key!==null&&!seen.has(value.key)||!Object.hasOwn(value,key))throw invalid()
    return value.key
  }
  const sortKey=setting(sort,'descending'), filterKey=setting(filter,'query')
  if(sort!=null&&typeof sort.descending!=='boolean'||filter!=null&&(typeof filter.query!=='string'||filter.query.length>120||/[\x00-\x1f\x7f]/.test(filter.query)))throw invalid()
  return {schemaVersion:1,id,folder,name:label,fields:columns,sort:{key:sortKey,descending:sort?.descending??false},filter:{key:filterKey,query:filter?.query??''}}
}
function front(text) {
  const bom=text.startsWith('\ufeff')?'\ufeff':''
  const open=/^---[ \t]*(\r\n|\n|\r)/.exec(text.slice(bom.length))
  if(!open)return {bom,meta:{},absent:true,eol:text.match(/\r\n|\n|\r/)?.[0]??'\n'}
  const start=bom.length+open[0].length
  const pattern=/(?:^|(?<=[\r\n]))(?:---|\.\.\.)[ \t]*(?:\r\n|\n|\r|$)/
  const close=pattern.exec(text.slice(start, HEAD+1))
  if(!close||start+close.index+close[0].length>HEAD)return {bad:true}
  const end=start+close.index, header=text.slice(start,end)
  try{
    const parsed=yaml.load(header,{schema:yaml.CORE_SCHEMA})
    if(parsed!==undefined&&parsed!==null&&!plain(parsed))return {bad:true}
    return {bom,eol:open[1],start,end,header,meta:parsed??{}}
  }catch{return {bad:true}}
}
function typed(value,type) {
  switch(type){
    case 'text':case 'status':return typeof value==='string'?value.slice(0,400):null
    case 'number':return typeof value==='number'&&Number.isFinite(value)?value:null
    case 'date':return typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)?value:null
    case 'checkbox':return typeof value==='boolean'?value:null
    case 'list':return Array.isArray(value)&&value.every(x=>typeof x==='string')?value.slice(0,20).map(x=>x.slice(0,80)):null
  }
}
async function fileBytes(workspace,id,rel,max,{metadata=false,head=false}={}) {
  const file=await workspace.resolve(id,rel,'file',{templates:metadata})
  const before=await fs.lstat(file)
  if(!before.isFile()||before.nlink!==1)throw invalid()
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  try{
    const opened=await handle.stat()
    if(!opened.isFile()||opened.nlink!==1||opened.ino!==before.ino||opened.dev!==before.dev||await workspace.resolve(id,rel,'file',{templates:metadata})!==file)throw invalid()
    const current=await fs.lstat(file)
    if(current.ino!==opened.ino||current.dev!==opened.dev||current.isSymbolicLink())throw invalid()
    if(!head&&opened.size>max)throw err('LIMIT','文件超出集合处理大小限制。')
    const data=Buffer.allocUnsafe(Math.min(opened.size+(head?0:1),max+1))
    let offset=0
    while(offset<data.length){
      const {bytesRead}=await handle.read(data,offset,data.length-offset,offset)
      if(!bytesRead)break
      offset+=bytesRead
    }
    const stamp=fileStamp(opened)
    if(fileStamp(await handle.stat())!==stamp||!head&&(offset>max||offset!==opened.size))throw conflict()
    return {file,bytes:data.subarray(0,offset),mode:opened.mode,size:opened.size,stamp,complete:offset===opened.size}
  }finally{await handle.close()}
}
function parseBytes(bytes,complete) {
  let text
  if(complete) return front(utf8(bytes))
  // Decode only complete lines from the prefix, so a multibyte character in the body cannot hide metadata.
  let end=Math.max(bytes.lastIndexOf(10),bytes.lastIndexOf(13))
  if(end<0)end=Math.min(bytes.length,3)
  else end++
  text=utf8(bytes.subarray(0,end))
  return front(text)
}
function statusText(text, key, value) {
  const src=front(text)
  if(src.bad)throw unsupported()
  if(src.absent)return src.bom+'---'+src.eol+key+': '+JSON.stringify(value)+src.eol+'---'+src.eol+text.slice(src.bom.length)
  // Only canonical top-level scalar keys are edited. Preserve quoting of the key, margin, comments and line breaks.
  // Re-parse the proposed patch and verify it changed no other parsed keys (anchors, folds, etc.).
  const quoted=key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
  const field=new RegExp(`^((?:${quoted}|"${quoted}"|'${quoted}')[ \\t]*:[ \\t]*)([^\\r\\n]*)`,'m')
  if(!Object.hasOwn(src.meta,key)&&src.meta!==null&&src.header.trimStart().startsWith('{'))throw unsupported()
  let updated=text
  if(Object.hasOwn(src.meta,key)){
    const hit=field.exec(src.header)
    if(!hit||typeof src.meta[key]!=='string'&&src.meta[key]!==null)throw unsupported()
    const scalar=/^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^#"'>|*&!\[\]{},][^#]*?)?([ \t]*)([ \t]+#.*|#.*)?$/.exec(hit[2])
    if(!scalar)throw unsupported()
    const suffix=scalar[1]+(scalar[2]??'')
    const needsSpace=!/[ \t]$/.test(hit[1])
    const tail=suffix.startsWith('#')?' '+suffix:suffix
    const idx=src.start+hit.index+hit[1].length
    updated=text.slice(0,idx)+(needsSpace?' ':'')+JSON.stringify(value)+tail+text.slice(idx+hit[2].length)
  }else{
    updated=text.slice(0,src.end)+key+': '+JSON.stringify(value)+src.eol+text.slice(src.end)
  }
  const checked=front(updated)
  if(checked.bad||checked.meta[key]!==value)throw unsupported()
  const retained=m=>Object.entries(m).filter(([k])=>k!==key)
  if(!isDeepStrictEqual(retained(src.meta),retained(checked.meta)))throw unsupported()
  return updated
}
async function viewDir(workspace,id,create=false) {
  let parent=await workspace.resolve(id,'','dir')
  for(const rel of ['.inspiration',DIR]){
    if(create)await fs.mkdir(path.join(parent,rel.split('/').at(-1))).catch(e=>{if(e.code!=='EEXIST')throw e})
    parent=await workspace.resolve(id,rel,'dir',{templates:true})
  }
  return parent
}
async function replace(workspace,id,rel,original,bytes,{metadata=false}={}) {
  const tmp=path.join(path.dirname(original.file),'.inspiration-'+randomUUID()+'.tmp')
  try {
    await fs.writeFile(tmp,bytes,{flag:'wx',mode:original.mode&0o777})
    const current=await fileBytes(workspace,id,rel,metadata?HEAD:MAX,{metadata})
    if(current.file!==original.file||current.stamp!==original.stamp||!current.bytes.equals(original.bytes))throw conflict()
    await fs.rename(tmp,original.file)
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
}
async function collectionFile(workspace,id,viewId){
  if(typeof viewId!=='string'||!uid.test(viewId))throw invalid()
  const rel=DIR+'/'+viewId+'.json'
  const file=await fileBytes(workspace,id,rel,HEAD,{metadata:true})
  let raw
  try{raw=JSON.parse(utf8(file.bytes))}catch{throw invalid()}
  if(raw?.schemaVersion!==1||raw.id!==viewId)throw invalid()
  return {view:config(raw),file,raw,rel}
}
const moveJournal='.pending-folder-move.json'
const movePending=()=>err('COLLECTION_MOVE_PENDING','上次文件夹移动未能恢复，集合暂时停用。请保留项目文件和 .inspiration/views 中的移动记录，以便恢复。')
const folderConflict=()=>err('CONFLICT','旧集合仍指向已移除的目录，不能安全移动。请先检查集合配置。')
async function safeViewDir(workspace,id){
  let dir
  try{dir=await viewDir(workspace,id)}catch(e){if(e.code==='ENOENT')return null;throw e}
  if(await fs.lstat(path.join(dir,moveJournal)).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e}))throw movePending()
  return dir
}
const foldPath=p=>process.platform==='win32'?p.toLowerCase():p
const subtree=(value,root)=>foldPath(value)===foldPath(root)||foldPath(value).startsWith(foldPath(root)+'/')
const identity=stat=>stat.dev+':'+stat.ino
async function directoryIdentity(file){
  const stat=await fs.lstat(file)
  if(!stat.isDirectory()||stat.isSymbolicLink())throw invalid()
  return identity(stat)
}
async function moveFolderWithCollections(workspace,id,from,to,src,dst){
  const dir=await safeViewDir(workspace,id)
  if(!dir)return workspace.moveNoReplace(src,dst)
  const changes=[]
  let count=0
  for await(const item of await fs.opendir(dir)){
    if(!item.name.endsWith('.json')||!uid.test(item.name.slice(0,-5)))continue
    if(++count>LIMIT)throw err('LIMIT','集合配置数量超出限制。')
    const record=await collectionFile(workspace,id,item.name.slice(0,-5))
    if(subtree(record.view.folder,to))throw folderConflict()
    if(!subtree(record.view.folder,from))continue
    // Do not transfer a stale pointer to a missing descendant; it could rebind later.
    await workspace.resolve(id,record.view.folder,'dir').catch(e=>{
      if(['ENOENT','INVALID','ENOTDIR'].includes(e.code))throw folderConflict()
      throw e
    })
    const suffix=record.view.folder.split('/').slice(from.split('/').length).join('/')
    const folder=suffix?to+'/'+suffix:to
    const bytes=Buffer.from(JSON.stringify({...record.raw,folder},null,2)+'\n')
    if(bytes.length>HEAD||folder.length>4096)throw err('LIMIT','迁移后的集合配置超出限制。')
    changes.push({...record,folder,bytes})
  }
  if(!changes.length)return workspace.moveNoReplace(src,dst)
  const sourceIdentity=await directoryIdentity(src)
  const journal=path.join(dir,moveJournal)
  // A surviving journal blocks collection reads/writes after a crash or failed rollback.
  // Store only project-relative paths; the views keep their full settings on disk.
  const record={schemaVersion:1,source:from,destination:to,views:changes.map(({view,folder})=>({id:view.id,from:view.folder,to:folder}))}
  const handle=await fs.open(journal,'wx',0o600).catch(e=>{if(e.code==='EEXIST')throw movePending();throw e})
  let journalIdentity
  const clearJournal=async()=>{
    const current=await fs.lstat(journal)
    if(!current.isFile()||current.isSymbolicLink()||identity(current)!==journalIdentity)throw movePending()
    await fs.unlink(journal)
  }
  try{
    try{
      journalIdentity=identity(await handle.stat())
      await handle.writeFile(JSON.stringify(record,null,2)+'\n')
      await handle.sync()
    }finally{await handle.close()}
  }catch(cause){
    try{await clearJournal()}
    catch(recoveryError){throw Object.assign(movePending(),{cause:recoveryError})}
    throw cause
  }
  let moved=false
  const published=[]
  try{
    if(await workspace.resolve(id,from,'dir')!==src||await directoryIdentity(src)!==sourceIdentity)throw conflict()
    await workspace.moveNoReplace(src,dst)
    moved=true
    if(await workspace.resolve(id,to,'dir')!==dst||await directoryIdentity(dst)!==sourceIdentity)throw conflict()
    for(const change of changes){
      await replace(workspace,id,change.rel,change.file,change.bytes,{metadata:true})
      published.push(change)
    }
    if(await workspace.resolve(id,to,'dir')!==dst||await directoryIdentity(dst)!==sourceIdentity)throw conflict()
    await clearJournal()
  }catch(cause){
    try{
      if(moved){
        if(await workspace.resolve(id,to,'dir')!==dst||await directoryIdentity(dst)!==sourceIdentity)throw movePending()
        await workspace.moveNoReplace(dst,src)
      }
      for(const change of published.reverse()){
        const current=await fileBytes(workspace,id,change.rel,HEAD,{metadata:true})
        if(!current.bytes.equals(change.bytes))throw movePending()
        await replace(workspace,id,change.rel,current,change.file.bytes,{metadata:true})
      }
      await clearJournal()
    }catch(recoveryError){throw Object.assign(movePending(),{cause:recoveryError})}
    throw cause
  }
}
function registerNoteCollections(handle,{workspace}){
  const load=(id,viewId)=>collectionFile(workspace,id,viewId)
  handle('collections:list',({id,folder})=>workspace.run(async ()=>{
    await workspace.resolve(id,folder,'dir')
    const dir=await safeViewDir(workspace,id)
    if(!dir)return []
    const views=[]
    let count=0
    for await(const item of await fs.opendir(dir)){
      if(!item.isFile()||!item.name.endsWith('.json')||!uid.test(item.name.slice(0,-5)))continue
      if(++count>LIMIT)throw err('LIMIT','集合配置数量超出限制。')
      try {
        const {view}=await load(id,item.name.slice(0,-5))
        if(view.folder===folder)views.push(view)
      }catch(e){if(!['INVALID','ENOENT','LIMIT','CONFLICT'].includes(e.code))throw e}
    }
    return views.sort((a,b)=>a.name.localeCompare(b.name))
  }))
  handle('collections:create',request=>workspace.run(async ()=>{
    const {id,folder,viewId}=request
    await safeViewDir(workspace,id)
    const view=config({...request,id:viewId??randomUUID()})
    await workspace.resolve(id,folder,'dir')
    const dir=await viewDir(workspace,id,true)
    const data=JSON.stringify(view,null,2)+'\n'
    if(Buffer.byteLength(data)>HEAD)throw err('LIMIT','集合配置过长。')
    if(viewId){
      const {view:old,file}=await load(id,viewId)
      if(old.folder!==folder)throw invalid()
      await replace(workspace,id,DIR+'/'+viewId+'.json',file,data,{metadata:true})
    }else await workspace.writeNew(dir,view.id+'.json',data)
    return view
  }))
  handle('collections:read',({id,viewId})=>workspace.run(async ()=>{
    await safeViewDir(workspace,id)
    const {view}=await load(id,viewId)
    const notes=(await workspace.list(id,view.folder)).filter(x=>x.type==='file')
    const rows=[]
    let total=0,truncated=notes.length>LIMIT
    for(const {name,rel} of notes.slice(0,LIMIT)){
      let data={}, version, unsupported=false
      try{
        const prefix=await fileBytes(workspace,id,rel,HEAD,{head:true})
        const parsed=parseBytes(prefix.bytes,prefix.complete)
        data=parsed.meta??{}
        unsupported=Boolean(parsed.bad)||prefix.size>MAX
        if(view.fields.some(f=>f.type==='status')&&!unsupported&&prefix.size<=MAX)version=noteVersion(prefix)
      }catch(e){
        if(e.code==='INVALID'||e.code==='ENOENT')continue
        if(!['CONFLICT','LIMIT','ERR_ENCODING_INVALID_ENCODED_DATA','EACCES','EPERM'].includes(e.code))throw e
        unsupported=true
      }
      const title=Object.hasOwn(data,'title')&&clean(data.title,400)||name.slice(0,-3)
      const fields=Object.fromEntries(view.fields.map(({key,type})=>[key,typed(Object.hasOwn(data,key)?data[key]:undefined,type)]))
      const row={rel,title,fields,version,unsupported}
      total+=Buffer.byteLength(JSON.stringify(row))
      if(total>4*1024*1024){truncated=true;break}
      rows.push(row)
    }
    return {view,rows,truncated}
  }))
  handle('collections:status',({id,viewId,rel,key,base,value})=>workspace.run(async ()=>{
    await safeViewDir(workspace,id)
    const {view}=await load(id,viewId)
    const field=view.fields.find(f=>f.type==='status'&&f.key===key)
    if(!field||!field.options.includes(value)||typeof rel!=='string'||!/\.md$/i.test(rel)||typeof base!=='string')throw invalid()
    const folder=rel.includes('/')?rel.slice(0,rel.lastIndexOf('/')):''
    if(folder!==view.folder||rel.split('/').at(-1).startsWith('.'))throw invalid()
    const original=await fileBytes(workspace,id,rel,MAX).catch(e=>{if(e.code==='ENOENT')throw conflict();throw e})
    if(noteVersion(original)!==base)throw conflict()
    const updated=Buffer.from(statusText(utf8(original.bytes),key,value),'utf8')
    if(updated.length>MAX)throw err('LIMIT','笔记超出集合处理大小限制。')
    if(!updated.equals(original.bytes))await replace(workspace,id,rel,original,updated)
    return {version:noteVersion(updated.equals(original.bytes)?original:await fileBytes(workspace,id,rel,HEAD,{head:true}))}
  }))
}
module.exports={registerNoteCollections,moveFolderWithCollections}
