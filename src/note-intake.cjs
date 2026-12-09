const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder}=require('node:util')
const MarkdownIt=require('markdown-it')

const MAX_NOTE=8*1024*1024,MAX_PARSE=2*1024*1024,MAX_IMAGE=6*1024*1024,MAX_TOTAL=96*1024*1024
const MAX_NOTES=300,MAX_SCAN=10000,MAX_ASSETS=1200,MAX_INPUT=100,TTL=20*60*1000
const imageTypes=/\.(png|jpe?g|webp|gif|bmp|avif)$/i
const makeError=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>makeError('INVALID','收录选择已过期或目标无效，请重新选择。')
const conflict=()=>makeError('CONFLICT','来源或目标在预览后发生了变化，未覆盖任何文件。请重新预览。')
const limit=()=>makeError('LIMIT','这批文件过多或过大，请分批收录。')
const missing=e=>e.code==='ENOENT'||e.code==='ENOTDIR'
const pathKey=p=>process.platform==='win32'?p.toLowerCase():p
const fold=s=>s.normalize('NFC').toLowerCase()
const join=(...names)=>names.filter(Boolean).join('/')
const validSegment=part=>typeof part==='string'&&Boolean(part)&&!part.startsWith('.')&&part.length<=255&&!/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(part)&&!/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)
function validRel(rel,empty=false){
  return typeof rel==='string'&&rel.length<=4096&&(empty&&rel===''||rel.split('/').every(validSegment))
}
function nativePath(root,rel){return path.join(root,...rel.split('/'))}
const within=(root,source)=>{
  const rel=path.relative(root,source)
  return rel!==''&&!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const same=(a,b)=>a.ino===b.ino&&a.dev===b.dev
const parser=new MarkdownIt({html:false,linkify:false,maxNesting:20})
async function safeStat(file,type){
  const stat=await fs.lstat(file,{bigint:true})
  const isKind=type==='dir'?stat.isDirectory():type==='file'?stat.isFile():stat.isDirectory()||stat.isFile()
  if(stat.isSymbolicLink()||!isKind||pathKey(await fs.realpath(file))!==pathKey(file))throw invalid()
  return stat
}
async function readFile(file,max){
  const before=await safeStat(file,'file')
  if(before.size>BigInt(max))throw limit()
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0)|(constants.O_NONBLOCK||0))
  try{
    const opened=await handle.stat({bigint:true})
    if(!opened.isFile()||!same(opened,before)||opened.size!==before.size)throw conflict()
    const bytes=Buffer.alloc(Number(opened.size)+1)
    let read=0
    while(read<bytes.length){
      const result=await handle.read(bytes,read,bytes.length-read,read)
      if(!result.bytesRead)break
      read+=result.bytesRead
    }
    const after=await handle.stat({bigint:true})
    if(read!==Number(opened.size)||!same(await safeStat(file,'file'),opened)||after.mtimeNs!==opened.mtimeNs)throw conflict()
    return bytes.subarray(0,read)
  }finally{await handle.close()}
}
function imageLinks(text){
  if(!text.includes('!['))return []
  if(Buffer.byteLength(text)>MAX_PARSE)throw limit()
  const refs=new Set()
  const add=t=>{
    if(t.type==='image')refs.add(t.attrGet('src'))
    if(t.children)for(const child of t.children)add(child)
  }
  for(const token of parser.parse(text,{}))add(token)
  return [...refs].filter(Boolean)
}
function extractImagePath(note,root,src){
  if(/^(?:https?:|data:|\/\/)/i.test(src))return null
  let decoded
  try{decoded=decodeURIComponent(src)}catch{return {reason:'链接编码无效'}}
  if(/[:\\?#\x00-\x1f]/.test(decoded)||decoded.startsWith('/'))return {reason:'不是安全的相对路径'}
  const absolute=path.resolve(path.dirname(note),...decoded.split('/'))
  if(!within(root,absolute))return {reason:'跨出所选目录'}
  const rel=path.relative(root,absolute).split(path.sep).join('/')
  if(!imageTypes.test(rel)||!validRel(rel))return {reason:'不支持此图片路径或格式'}
  return {absolute,rel}
}
function renameLeaf(name,i,folder){
  const ext=folder?'':path.extname(name),base=name.slice(0,name.length-ext.length)
  // Limit UTF-8 byte length so the suggested name also works on Linux/macOS.
  const suffix=' ('+i+')'+ext
  const points=[...base]
  while(points.length&&Buffer.byteLength(points.join('')+suffix)>255)points.pop()
  if(!points.length)throw invalid()
  return points.join('')+suffix
}
class CapabilitySet{
  values=new Map()
  constructor(max){this.max=max}
  put(data){
    for(const [id,v] of this.values)if(Date.now()>v.expires)this.values.delete(id)
    if(this.values.size>=this.max)this.values.delete(this.values.keys().next().value)
    const id=randomUUID()
    this.values.set(id,{data,expires:Date.now()+TTL})
    return id
  }
  get(id,consume=false){
    const entry=typeof id==='string'&&this.values.get(id)
    if(!entry||entry.expires<Date.now())throw invalid()
    if(consume)this.values.delete(id)
    return entry.data
  }
}
async function walkNotes(root,state){
  const files=[],dirs=['']
  for(let x=0;x<dirs.length;x++){
    const relative=dirs[x],dir=nativePath(root,relative)
    await safeStat(dir,'dir')
    for await(const entry of await fs.opendir(dir)){
      if(++state.scanned>MAX_SCAN)throw limit()
      if(!validSegment(entry.name)||entry.isSymbolicLink())continue
      const next=join(relative,entry.name)
      if(next.length>4096)throw limit()
      if(entry.isDirectory())dirs.push(next)
      else if(entry.isFile()&&/\.md$/i.test(entry.name)){
        if(++state.notes>MAX_NOTES)throw limit()
        files.push(next)
      }
    }
    // Give the main process a chance to service other IPC between directories.
    await new Promise(resolve=>setImmediate(resolve))
  }
  return files.sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}))
}
async function findEntry(root,rel,cache){
  let dir=root
  for(const [i,part] of rel.split('/').entries()){
    let entries=cache.get(dir)
    if(!entries){
      entries=await fs.readdir(dir,{withFileTypes:true})
      cache.set(dir,entries)
    }
    const hits=entries.filter(e=>fold(e.name)===fold(part))
    if(!hits.length)return null
    // Case/normalization variants are occupied even on case-sensitive volumes.
    if(hits.length!==1||hits[0].name!==part)return {kind:'other',absolute:path.join(dir,hits[0].name)}
    const hit=hits[0],file=path.join(dir,hit.name)
    if(i===rel.split('/').length-1)return {kind:hit.isDirectory()?'dir':hit.isFile()?'file':'other',absolute:file}
    if(!hit.isDirectory())return {kind:'other',absolute:file}
    await safeStat(file,'dir')
    dir=file
  }
  return null
}

function registerNoteIntake(handle,{workspace,pickSources}){
  const grants=new CapabilitySet(20),plans=new CapabilitySet(12)
  function grant(paths){
    if(!Array.isArray(paths)||paths.length>MAX_INPUT)throw limit()
    const unique=new Map()
    for(const p of paths){
      if(typeof p!=='string'||p.length>4096||!path.isAbsolute(p)||p.includes('\0'))throw invalid()
      const full=path.resolve(p)
      if(path.basename(full)===''||!validSegment(path.basename(full)))throw invalid()
      unique.set(pathKey(full),full)
    }
    const selected=[...unique.values()]
    return selected.length?{token:grants.put(selected),count:selected.length}:null
  }
  handle('intakePick',async kind=>{
    if(kind!=='files'&&kind!=='folders')throw invalid()
    return grant((await pickSources(kind))??[])
  })
  handle('intakeInspect',async (id,destRel,grantToken,mode)=>{
    if((mode!=='skip'&&mode!=='rename')||!validRel(destRel,true))throw invalid()
    const paths=grants.get(grantToken)
    const destination=await workspace.resolve(id,destRel,'dir')
    const destStat=await safeStat(destination,'dir')
    const warnings=[],warn=x=>{if(warnings.length<150&&!warnings.includes(x))warnings.push(x)}
    const seenNotes=new Set(),planned=new Map(),plannedDirs=new Set(),reserved=new Set(),assets=new Map(),cache=new Map()
    const items=[],state={notes:0,scanned:0,bytes:0}
    async function getAsset(source,pathRel){
      let asset=assets.get(pathKey(source))
      if(!asset){
        if(assets.size>=MAX_ASSETS)throw limit()
        const bytes=await readFile(source,MAX_IMAGE)
        state.bytes+=bytes.length
        if(state.bytes>MAX_TOTAL)throw limit()
        asset={source,max:MAX_IMAGE,hash:digest(bytes),size:bytes.length,asset:true}
        assets.set(pathKey(source),asset)
      }
      return {...asset,rel:pathRel}
    }
    function ancestors(rel){
      const seg=rel.split('/')
      return seg.slice(0,-1).map((_,i)=>fold(seg.slice(0,i+1).join('/')))
    }
    function addRecord(record){
      planned.set(fold(record.rel),record)
      for(const dir of ancestors(record.rel))plannedDirs.add(dir)
    }
    function structuralConflict(rel){
      return plannedDirs.has(fold(rel))||ancestors(rel).some(dir=>planned.has(dir))
    }
    async function nextName(name,folder){
      const collides=async current=>reserved.has(fold(current))||planned.has(fold(current))||plannedDirs.has(fold(current))||Boolean(await findEntry(destination,current,cache))
      if(!await collides(name))return name
      if(mode==='skip')return null
      for(let i=2;i<=9999;i++){
        const candidate=renameLeaf(name,i,folder)
        if(!await collides(candidate))return candidate
      }
      throw limit()
    }
    const selected=[]
    for(const source of paths){
      try{selected.push({source,folder:(await safeStat(source)).isDirectory()})}
      catch{warn(path.basename(source)+'：无法读取或不是普通文件／文件夹。')}
    }
    const directories=selected.filter(s=>s.folder).map(s=>s.source)
    for(const {source:selection,folder} of selected){
      if(directories.some(dir=>within(dir,selection)))continue
      const base=path.basename(selection),root=folder?selection:path.dirname(selection)
      if(!folder&&!/\.md$/i.test(base)){warn(base+'：只收录 Markdown 或文件夹。');continue}
      if(!folder&&++state.notes>MAX_NOTES)throw limit()
      const files=folder?await walkNotes(root,state):[base]
      if(!files.length){warn(base+'：没有可收录的 Markdown。');continue}
      const available=await nextName(base,folder)
      let reservedForNotes=false
      for(const file of files){
        const source=nativePath(root,file),label=folder?join(base,file):file
        if(seenNotes.has(pathKey(source)))continue
        seenNotes.add(pathKey(source))
        const rel=folder?join(available??base,file):available??base
        const item={source:label,target:join(destRel,rel),status:available?(available===base?'ready':'renamed'):'skipped'}
        items.push(item)
        if(!available||!validRel(join(destRel,rel))){
          item.status='skipped';warn(label+'：目标同名或路径过长。');continue
        }
        let bytes,text
        try{
          bytes=await readFile(source,MAX_NOTE)
          text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
        }catch(e){
          item.status='skipped';warn(label+'：不是可读取的 UTF-8 Markdown，或超出单篇大小限制。');continue
        }
        state.bytes+=bytes.length
        if(state.bytes>MAX_TOTAL)throw limit()
        let urls
        try{urls=imageLinks(text)}catch{
          item.status='skipped';warn(label+'：大文档图片无法安全预检，请先拆分后收录。');continue
        }
        let blocked=Boolean(planned.has(fold(rel))||structuralConflict(rel)),pending=new Map()
        for(const url of urls){
          const linked=extractImagePath(source,root,url)
          if(!linked)continue
          if(linked.reason){
            warn(label+'：图片 '+url.slice(0,150)+' '+linked.reason+'，未读取。')
            if(linked.reason==='跨出所选目录'||linked.reason==='不是安全的相对路径')blocked=true
            continue
          }
          const target=folder?join(available,linked.rel):linked.rel
          if(!validRel(join(destRel,target))){blocked=true;warn(label+'：图片路径过长。');continue}
          let record
          try{record=await getAsset(linked.absolute,target)}catch(e){
            // A missing/skipped local asset must not silently point at a file
            // already present in the destination project.
            blocked=true;warn(label+'：无法安全读取图片 '+linked.rel+'。');continue
          }
          const key=fold(target),before=pending.get(key)||planned.get(key)
          if(before){
            if(before.hash!==record.hash||before.rel!==target){blocked=true;warn(label+'：图片 '+target+' 与另一项重名，未覆盖。')}
            continue
          }
          if(structuralConflict(target)){blocked=true;warn(label+'：图片 '+target+' 的目录与计划中的文件冲突。');continue}
          const found=await findEntry(destination,target,cache)
          if(found){
            if(found.kind==='file'){
              let existing
              try{existing=await readFile(found.absolute,MAX_IMAGE)}catch{}
              if(existing&&digest(existing)===record.hash){record.reuse=true;pending.set(key,record);continue}
            }
            blocked=true;warn(label+'：图片 '+target+' 与目标中的内容冲突，未覆盖。');continue
          }
          pending.set(key,record)
        }
        if(blocked){item.status='skipped';warn(label+'：为避免引用到错误图片，已跳过此笔记。');continue}
        for(const record of pending.values())addRecord(record)
        addRecord({source,rel,max:MAX_NOTE,hash:digest(bytes),size:bytes.length,asset:false})
        reservedForNotes=true
      }
      if(available&&reservedForNotes)reserved.add(fold(available))
      if(!folder&&available!==base&&reservedForNotes)
        warn(base+'：单篇改名后，请检查其他笔记中指向原文件名的链接。')
    }
    const token=plans.put({id,destRel,destination,destStat,files:[...planned.values()],items,warnings})
    return {token,items,warnings}
  })
  handle('intakeCommit',async token=>{
    const plan=plans.get(token,true)
    return workspace.run(async()=>{
      const {id,destRel,destination,destStat,files,items,warnings}=plan
      const cache=new Map(),loaded=[]
      try{
        if(await workspace.resolve(id,destRel,'dir')!==destination||!same(destStat,await safeStat(destination,'dir')))throw conflict()
        for(const rec of files){
          const bytes=await readFile(rec.source,rec.max)
          if(bytes.length!==rec.size||digest(bytes)!==rec.hash)throw conflict()
          const found=await findEntry(destination,rec.rel,cache)
          if(rec.reuse){
            if(found?.kind!=='file'||digest(await readFile(found.absolute,rec.max))!==rec.hash)throw conflict()
          }else{
            if(found)throw conflict()
            loaded.push({rec,bytes})
          }
        }
      }catch{throw conflict()}
      async function targetParent(rel){
        const names=rel.split('/').slice(0,-1)
        if(await workspace.resolve(id,destRel,'dir')!==destination||!same(destStat,await safeStat(destination,'dir')))throw conflict()
        let parent=destination,sub=destRel
        for(const name of names){
          await fs.mkdir(path.join(parent,name)).catch(e=>{if(e.code!=='EEXIST')throw e})
          sub=join(sub,name)
          parent=await workspace.resolve(id,sub,'dir')
        }
        return parent
      }
      const imported=[],resultWarnings=warnings.slice()
      const skipped=items.filter(i=>i.status==='skipped').map(i=>i.source)
      // Assets must exist before any dependent Markdown is exposed. In an OS
      // race or disk failure, don't publish further notes. Only created files,
      // never pre-existing project or source contents, may remain.
      loaded.sort((a,b)=>Number(b.rec.asset)-Number(a.rec.asset))
      let failed=false
      for(const {rec,bytes} of loaded){
        try{
          if(failed)throw conflict()
          if(await findEntry(destination,rec.rel,new Map()))throw conflict()
          const parent=await targetParent(rec.rel)
          await workspace.writeNew(parent,rec.rel.split('/').at(-1),bytes)
          if(!rec.asset)imported.push(join(destRel,rec.rel))
        }catch{
          if(!failed)resultWarnings.push(join(destRel,rec.rel)+'：写入失败，未覆盖原文件，已停止收录。此前已写入的文件保留。')
          failed=true
          if(!rec.asset)skipped.push(join(destRel,rec.rel))
        }
      }
      return {imported,skipped,warnings:resultWarnings}
    })
  })
  return {grant}
}
module.exports={registerNoteIntake}
