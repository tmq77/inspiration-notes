const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID,createHash}=require('node:crypto')
const {stageNote}=require('./note-file.cjs')
const {noReplace}=require('./no-replace.cjs')

const MAX_TEXT=8*1024*1024,MAX_TOTAL=16*1024*1024,MAX_COUNT=512,MAX_HEADER=4096
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
const hash=value=>createHash('sha256').update(value).digest('hex')
const scopeKey=project=>hash(JSON.stringify(project))
const validProject=value=>typeof value==='string'&&value.length>0&&value.length<=200
const issue=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>issue('INVALID','随手记或所属项目无效。')
const conflict=()=>issue('CONFLICT','这条随手记已变更或移除，请重新打开后再试。')
const broken=()=>issue('INVALID','随手记存储异常，原记录仍保留。请检查本机应用数据目录。')
const capacity=()=>issue('LIMIT','当前随手记空间已满（512 条或 16 MiB），请先将已有内容转为笔记。')
const missing=error=>{if(error.code==='ENOENT')return null;throw error}
const stamp=stat=>[stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')

// A record is a single metadata line followed by unmodified UTF-8. Hash both
// so that a deleted and recreated ID cannot accept an older pending update.
async function readRecord(file,project,id){
  const before=await fs.lstat(file,{bigint:true}).catch(missing)
  if(!before)return null
  if(!before.isFile()||before.nlink!==1n||before.size>MAX_TEXT+MAX_HEADER)throw broken()
  const handle=await fs.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0))
  try{
    if(stamp(await handle.stat({bigint:true}))!==stamp(before))throw conflict()
    const size=Number(before.size),bytes=Buffer.alloc(size+1)
    let total=0
    while(total<bytes.length){
      const {bytesRead}=await handle.read(bytes,total,bytes.length-total,total)
      if(!bytesRead)break
      total+=bytesRead
    }
    if(total!==size||stamp(await fs.lstat(file,{bigint:true}))!==stamp(before))throw conflict()
    const split=bytes.subarray(0,Math.min(MAX_HEADER,total)).indexOf(10)
    if(split<0||total-split-1>MAX_TEXT)throw broken()
    const meta=JSON.parse(bytes.toString('utf8',0,split))
    const orphan=project===undefined
    if(orphan){
      if(!validProject(meta?.project)||scopeKey(meta.project)!==path.basename(path.dirname(file)))throw broken()
    }else if(meta?.project!==project)throw broken()
    if(meta.id!==id||!uuid(meta.nonce)||!Number.isSafeInteger(meta.created)||
       !Number.isSafeInteger(meta.updated)||meta.created<0||meta.updated<meta.created)throw broken()
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(split+1,total))
    const row={id,text,created:meta.created,updated:meta.updated,version:hash(bytes.subarray(0,total))}
    if(orphan)row.orphanProject=meta.project
    return row
  }catch(error){
    if(error instanceof SyntaxError||error instanceof TypeError)throw broken()
    throw error
  }finally{await handle.close()}
}

function registerQuickDrafts(handle,{workspace,dir}){
  const known=project=>workspace.projects().some(p=>p.id===project)
  async function folderFor(project,create=false){
    if(project!==null&&!validProject(project))throw invalid()
    const registered=project===null||known(project)
    const folder=path.join(dir,scopeKey(project))
    for(const place of [dir,folder]){
      if(create&&registered)await fs.mkdir(place,{mode:0o700,recursive:true})
      const info=await fs.lstat(place).catch(missing)
      if(!info){
        if(!registered)throw invalid()
        return null
      }
      if(!info.isDirectory()||info.isSymbolicLink())throw broken()
    }
    return folder
  }
  async function entries(folder,{except,read,recover=false}){
    let count=0,bytes=0,skipped=0
    for await(const item of await fs.opendir(folder)){
      const id=item.name.slice(0,-6)
      if(!item.name.endsWith('.quick')||!uuid(id)||id===except)continue
      try{
        if(!item.isFile())throw broken()
        const file=path.join(folder,item.name)
        const size=(await fs.lstat(file)).size
        if(count>=MAX_COUNT||bytes+size>MAX_TOTAL)throw capacity()
        if(read)await read(file,id)
        // Only a recovery read can skip an entry. Saves always account for
        // the full on-disk usage, including damaged records.
        count++
        bytes+=size
      }catch(error){
        if(!recover)throw error
        skipped++
      }
    }
    return {count,bytes,skipped}
  }
  async function list(project,options){
    const folder=await folderFor(project)
    const recover=options?.recover===true
    const rows=[]
    let skipped=0
    async function collect(place,scope){
      const result=await entries(place,{recover,async read(file,id){
        const row=await readRecord(file,scope,id)
        if(row)rows.push(row)
        else if(recover)throw conflict()
      }})
      skipped+=result.skipped
    }
    if(folder)await collect(folder,project)
    if(project===null){
      // A missing project folder is still registered. Only lost registry
      // entries are recoverable here, and none are moved into the local scope.
      const registered=new Set([scopeKey(null),...workspace.projects().map(p=>scopeKey(p.id))])
      const places=await fs.readdir(dir,{withFileTypes:true}).catch(missing)
      for(const place of places??[]){
        if(!place.isDirectory()||!/^[0-9a-f]{64}$/.test(place.name)||registered.has(place.name))continue
        await collect(path.join(dir,place.name),undefined)
      }
    }
    const active=new Set(workspace.projects().map(p=>p.id))
    const records=rows.filter(row=>!row.orphanProject||!active.has(row.orphanProject))
      .sort((a,b)=>b.updated-a.updated||a.id.localeCompare(b.id))
    return recover?{records,skipped}:records
  }
  async function save(project,request){
    const {id=randomUUID(),text,version=null}=request??{}
    if(!uuid(id)||typeof text!=='string'||!text.isWellFormed())throw invalid()
    if(Buffer.byteLength(text)>MAX_TEXT)throw issue('LIMIT','单条随手记不能超过 8 MiB。')
    const folder=await folderFor(project,true),file=path.join(folder,id+'.quick')
    const old=await readRecord(file,project,id)
    // A retry after a missed response must not duplicate a new draft.
    if(old?.text===text)return old
    if((old?.version??null)!==version)throw conflict()
    if(!old&&project!==null&&!known(project))throw invalid()
    const updated=Math.max(Date.now(),(old?.updated??0)+1),created=old?.created??updated
    const header=JSON.stringify({project,id,created,updated,nonce:randomUUID()})+'\n'
    const bytes=Buffer.from(header+text)
    const usage=await entries(folder,{except:id})
    if(usage.count>=MAX_COUNT||usage.bytes+bytes.length>MAX_TOTAL)throw capacity()
    const temp=path.join(folder,randomUUID()+'.tmp')
    try{
      await stageNote(temp,bytes,0o600)
      if(old){
        if((await readRecord(file,project,id))?.version!==version)throw conflict()
        await fs.rename(temp,file)
      }else{
        try{await noReplace(temp,file)}
        catch(error){
          if(error.code!=='EEXIST')throw error
          const existing=await readRecord(file,project,id)
          if(existing?.text===text)return existing
          throw conflict()
        }
      }
      return {id,text,created,updated,version:hash(bytes)}
    }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
  }
  async function current(project,id,version){
    if(!uuid(id)||typeof version!=='string')throw invalid()
    const folder=await folderFor(project)
    if(!folder)throw conflict()
    const file=path.join(folder,id+'.quick')
    const row=await readRecord(file,project,id)
    if(!row||row.version!==version)throw conflict()
    return {file,row}
  }
  async function remove(project,id,version){
    const {file}=await current(project,id,version)
    await fs.unlink(file)
    return true
  }
  async function publish(project,id,version,target,parent,title){
    if(typeof parent!=='string'||parent.split('/').some(part=>part.startsWith('.'))||typeof title!=='string')throw invalid()
    const nameLength=title.length+(/\.md$/i.test(title)?0:3)
    if((parent?parent.length+1:0)+nameLength>4096)throw invalid()
    const {row}=await current(project,id,version)
    if(!known(target)||(project!==null&&known(project)&&project!==target))throw invalid()
    // Reuse template creation's no-replace operation. Check an orphan's
    // eligibility again inside the workspace queue, immediately before use.
    let writer=workspace
    if(project!==null&&project!==target){
      writer=Object.create(workspace)
      writer.run=task=>workspace.run(()=>{
        if(known(project))throw invalid()
        return task()
      })
    }
    const rel=await writer.noteFromTemplate(target,parent,title,row.text)
    try{
      // Flush before giving up the local copy. Windows needs a writable handle.
      const file=await workspace.resolve(target,rel,'file')
      const handle=await fs.open(file,fs.constants.O_RDWR|(fs.constants.O_NOFOLLOW??0))
      try{await handle.sync()}finally{await handle.close()}
      if((await workspace.read(target,rel)).version!==hash(row.text))throw conflict()
      await remove(project,id,version)
      return {rel,retained:false}
    }catch{
      // The note already exists. Never report this as a failed creation or
      // delete a newer local edit that arrived while writing the file.
      return {rel,retained:true}
    }
  }
  let queue=Promise.resolve()
  for(const [channel,action] of Object.entries({quickDraftList:list,quickDraftSave:save,quickDraftRemove:remove,quickDraftPublish:publish})){
    handle(channel,(...args)=>{
      const result=queue.then(()=>action(...args))
      queue=result.catch(()=>{})
      return result
    })
  }
}
module.exports={registerQuickDrafts}
