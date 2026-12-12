const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {createHash,randomUUID}=require('node:crypto')
const path=require('node:path')
const {TextDecoder}=require('node:util')
const {setImmediate:yieldToLoop}=require('node:timers/promises')
const {within,mapped,planLinks}=require('./relocate-markdown-links.cjs')
const MAX_TEXT=2*1024*1024
const MAX_BYTES=64*1024*1024
const MAX_WRITES=512
const READ_BATCH=8
const TTL=5*60*1000
const MAX_PREVIEWS=12
const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const issue=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>issue('INVALID','移动请求或链接预览无效，请重新选择目标。')
const stale=()=>issue('CONFLICT','预览后项目文件发生变化，未继续修改。请重新预览。')
const draftBlocked=()=>issue('DRAFT','移动或链接修正涉及未保存或待恢复的草稿，请先处理草稿。')
const fold=p=>process.platform==='win32'?p.toLowerCase():p
const identity=stat=>stat.dev+':'+stat.ino
const revision=stat=>[identity(stat),stat.size,stat.mtimeNs,stat.ctimeNs].join(':')
const nameOk=s=>typeof s==='string'&&s.length>0&&s.length<=255&&!/[<>:"/\\|?*\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)&&!/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s)
const relOk=(s,empty=false)=>typeof s==='string'&&s.length<=4096&&((empty&&s==='')||(s.split('/').every(nameOk)&&!s.startsWith('.')))
const basename=s=>path.posix.basename(s)
const parentOf=s=>s.includes('/')?path.posix.dirname(s):''
const arrayLimit=(xs,max)=>Array.isArray(xs)&&xs.length<=max
const maybeMissing=e=>['ENOENT','ENOTDIR','INVALID'].includes(e?.code)
const sameEndpoints=(a,b)=>a.root===b.root&&a.sourceId===b.sourceId&&a.destParentId===b.destParentId

async function statNode(file,kind){
  const stat=await fs.lstat(file,{bigint:true})
  if(stat.isSymbolicLink()||!(kind==='dir'?stat.isDirectory():stat.isFile()))throw invalid()
  return stat
}
async function readRaw(ws,id,rel,max=MAX_TEXT){
  const file=await ws.resolve(id,rel,'file')
  const before=await statNode(file,'file')
  if(before.size>BigInt(max))throw issue('LIMIT','单篇笔记过大，未扫描其中的链接。')
  const h=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0))
  try{
    const first=await h.stat({bigint:true})
    if(!first.isFile()||revision(before)!==revision(first))throw stale()
    const storage=Buffer.alloc(Number(first.size)+1)
    let offset=0
    while(offset<storage.length){
      const {bytesRead}=await h.read(storage,offset,storage.length-offset,offset)
      if(!bytesRead)break
      offset+=bytesRead
    }
    if(offset!==Number(first.size)||revision(await h.stat({bigint:true}))!==revision(first)||
      await ws.resolve(id,rel,'file')!==file||revision(await statNode(file,'file'))!==revision(first))throw stale()
    const bytes=storage.subarray(0,offset)
    return {file,bytes,digest:hash(bytes),id:identity(first),mode:Number(first.mode&0o777n)}
  }finally{await h.close()}
}
async function checkedWrite(ws,id,rel,before,bytes){
  const file=await ws.resolve(id,rel,'file')
  const temp=path.join(path.dirname(file),'.inspiration-link-'+randomUUID()+'.tmp')
  let h
  try{
    h=await fs.open(temp,'wx',before.mode)
    await h.writeFile(bytes)
    await h.sync()
    const nextId=identity(await h.stat({bigint:true}))
    await h.close()
    h=null
    const current=await readRaw(ws,id,rel,MAX_TEXT+256*1024)
    if(current.file!==file||current.digest!==before.digest||current.id!==before.id)throw stale()
    // Same-directory atomic publication; the latest source is checked immediately
    // before publication, as in the ordinary note save path.
    await fs.rename(temp,file)
    return {digest:hash(bytes),id:nextId,mode:before.mode}
  }finally{
    if(h)await h.close().catch(()=>{})
    await fs.rm(temp,{force:true}).catch(()=>{})
  }
}

async function validate(ws,request){
  const {id,rel,kind,parent}=request??{}
  let {name}=request??{}
  if(typeof id!=='string'||id.length>128||!['file','dir'].includes(kind)||!relOk(rel)||
    !relOk(parent,true)||!nameOk(name)||name.startsWith('.')||kind==='file'&&!/\.md$/i.test(rel))throw invalid()
  if(kind==='file'&&!/\.md$/i.test(name))name+='.md'
  if(!nameOk(name))throw invalid()
  const next=parent?parent+'/'+name:name
  if(next.length>4096||rel!==next&&rel.toLowerCase()===next.toLowerCase())throw invalid()
  const root=await ws.resolve(id,'','dir')
  const source=await ws.resolve(id,rel,kind)
  const destDir=await ws.resolve(id,parent,'dir')
  if(kind==='dir'&&within(parent,{rel,kind}))throw invalid()
  const sourceId=identity(await statNode(source,kind))
  const destParentId=identity(await statNode(destDir,'dir'))
  if(rel!==next){
    if(await fs.lstat(path.join(destDir,name)).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw e}))
      throw issue('EEXIST','目标目录中已有同名文件或文件夹。')
  }
  return {id,rel,kind,parent,name,next,root,sourceId,destParentId}
}
async function build(ws,move,retain=false){
  const {id,rel,next,kind}=move
  if(rel===next)return {digest:'same',changes:[],skipped:[],links:0}
  const listing=await ws.notePaths(id,{maxNotes:6000,maxEntries:40000})
  const paths=[...listing.paths]
  if(kind==='file'&&!paths.some(p=>fold(p)===fold(rel)))paths.unshift(rel)
  const changes=[],skipped=[]
  const account=createHash('sha256')
  const add=value=>account.update(JSON.stringify(value)+'\n')
  const targets=new Map()
  async function resolve(target){
    const key=fold(target)
    if(targets.has(key))return targets.get(key)
    if(targets.size>=40000)return null
    let value=null
    try{
      const file=await ws.resolve(id,target,'file')
      const real=await fs.realpath(file)
      const actual=path.relative(move.root,real).split(path.sep).join('/')
      if(relOk(actual)&&fold(actual)===key)value={rel:actual,id:identity(await statNode(file,'file'))}
    }catch(e){if(!maybeMissing(e)&&!['EACCES','EPERM'].includes(e?.code))throw e}
    targets.set(key,value)
    return value
  }
  let links=0,used=0
  if(listing.truncated)skipped.push({rel:'',reason:'目录扫描达到上限，部分笔记未检查'})
  async function inspect({file,old,error}){
    if(error){
      if(error.code==='CONFLICT')throw error
      skipped.push({rel:file,reason:error.code==='LIMIT'?'笔记过大，未检查':'笔记无法读取，未检查'})
      add([file,error.code])
      return
    }
    used+=old.bytes.length
    add([file,old.digest,old.id])
    let result
    try{
      const text=utf8.decode(old.bytes)
      // Local Markdown links (including references) need '['. HTML paths
      // need '<'. Keep the full byte and identity checks even for plain text.
      if(!text.includes('[')&&!text.includes('<'))return
      result=await planLinks(text,file,move,resolve)
    }catch(e){
      // An unrecognized encoding, syntax or exhausted parser must never make
      // us guess at source positions or silently rewrite a binary file.
      if(['EIO','ENOSPC','EMFILE','ENFILE'].includes(e.code))throw e
      skipped.push({rel:file,reason:'笔记编码或格式无法安全检查'})
      add([file,'unparsed'])
      return
    }
    if(result.skipped.length)skipped.push({rel:file,reason:result.skipped.join('；')})
    if(!result.edits.length)return
    const bytes=Buffer.from(result.text)
    if(bytes.length>MAX_TEXT+256*1024){
      skipped.push({rel:file,reason:'修正后笔记过大，未改写'})
      add([file,'expanded'])
      return
    }
    const targets=result.edits.map(x=>({before:x.target.rel,next:x.actual,id:x.target.id}))
    const change={rel:file,next:mapped(file,move),count:result.edits.length}
    changes.push(retain?{...change,old,bytes,targets}:change)
    add([change,hash(bytes),targets])
    links+=change.count
  }
  for(let i=0;i<paths.length;){
    if(used>=MAX_BYTES||changes.length>=MAX_WRITES){
      skipped.push({rel:'',reason:'处理量达到上限，部分笔记未检查'})
      add(['limit',paths[i],paths.length])
      break
    }
    // Only the reads overlap. Reserve room for each file at the maximum
    // size, and keep hashing, target resolution and planning in path order.
    const slots=Math.max(1,Math.floor((MAX_BYTES-used)/MAX_TEXT))
    const count=Math.min(READ_BATCH,slots,MAX_WRITES-changes.length)
    const batch=await Promise.all(paths.slice(i,i+count).map(async file=>{
      try{return {file,old:await readRaw(ws,id,file)}}
      catch(error){return {file,error}}
    }))
    let start=performance.now()
    for(const item of batch){
      await inspect(item)
      if(performance.now()-start>12){
        await yieldToLoop()
        start=performance.now()
      }
    }
    i+=batch.length
  }
  add([listing.truncated,skipped])
  return {changes,skipped,links,digest:account.digest('hex')}
}
const summarize=plan=>({changes:plan.changes,skipped:plan.skipped,links:plan.links})
function createLinkAwareMoves(ws,{drafts=async()=>[]}={}){
  const previews=new Map()
  const clock=()=>Date.now()
  // Workspace.relocate normally acquires the same queue. This narrow façade
  // calls that unchanged implementation under the lock already held by
  // commit, including bookmark/snapshot/collection hooks and no-replace.
  const locked=Object.create(ws)
  locked.run=fn=>fn()
  async function checkDrafts(move,rows,dirty){
    const local=(await drafts()).filter(d=>d.project===move.id).map(d=>d.rel)
    const writer=new Set(rows.map(x=>fold(x.rel)))
    if([...dirty,...local].some(p=>relOk(p)&&(within(p,move)||writer.has(fold(p)))))throw draftBlocked()
  }
  async function checkTargets(id,rows,moved){
    const unique=new Map(rows.flatMap(row=>row.targets.map(t=>[moved?t.next:t.before,t.id])))
    for(const [rel,expected] of unique){
      const actual=await ws.resolve(id,rel,'file').catch(()=>null)
      if(!actual||identity(await statNode(actual,'file'))!==expected)throw stale()
    }
  }
  const publicChange=({rel,next})=>({rel,next})
  const partial=(next,changed=[])=>({next,changed,repaired:0,partial:true,
    message:'文件已移动，但链接修正未能全部完成或撤回。未覆盖检测到的外部修改；请检查预览中列出的笔记。'})
  async function occupies(move,rel,expected){
    try{return identity(await statNode(await ws.resolve(move.id,rel,move.kind),move.kind))===expected}
    catch{return false}
  }
  return {
    preview:request=>ws.run(async()=>{
      const move=await validate(ws,request),plan=await build(ws,move)
      const token=randomUUID(),now=clock()
      for(const [id,value] of previews)if(value.expiry<=now)previews.delete(id)
      if(previews.size>=MAX_PREVIEWS)previews.delete(previews.keys().next().value)
      previews.set(token,{move,digest:plan.digest,expiry:now+TTL})
      return {token,next:move.next,...summarize(plan)}
    }),
    commit:request=>ws.run(async()=>{
      const {id,token,repair,dirty=[]}=request??{}
      if(typeof token!=='string'||typeof repair!=='boolean'||!arrayLimit(dirty,8000)||!dirty.every(p=>relOk(p)))throw invalid()
      const saved=previews.get(token)
      if(!saved||saved.move.id!==id||saved.expiry<=clock())throw stale()
      previews.delete(token)
      const move=await validate(ws,saved.move)
      if(!sameEndpoints(saved.move,move))throw stale()
      const {rel,kind,parent,name,next}=move
      const plan=repair?await build(ws,move,true):{changes:[],skipped:[],links:0}
      if(repair&&saved.digest!==plan.digest)throw stale()
      await checkDrafts(move,plan.changes,dirty)
      await checkTargets(id,plan.changes,false)
      for(const row of plan.changes){
        const current=await readRaw(ws,id,row.rel)
        if(current.id!==row.old.id||current.digest!==row.old.digest)throw stale()
      }
      if(rel===next)return {next,changed:[],repaired:0}
      if(!sameEndpoints(move,await validate(ws,move)))throw stale()
      try{await locked.relocate(id,rel,kind,parent,name)}
      catch(e){
        if(await occupies(move,next,move.sourceId))return partial(next)
        throw e
      }
      const committed=[]
      try{
        await checkTargets(id,plan.changes,true)
        for(const row of plan.changes){
          const written=await checkedWrite(ws,id,row.next,row.old,row.bytes)
          committed.push({row,written})
        }
      }catch(cause){
        const remaining=[]
        let sourceId=move.sourceId
        for(const {row,written} of committed.reverse()){
          try{
            const restored=await checkedWrite(ws,id,row.next,written,row.old.bytes)
            // Atomic replacement during repair and rollback gives our own
            // moved file a fresh identity; only accept the restored identity.
            if(kind==='file'&&fold(row.next)===fold(next))sourceId=restored.id
          }
          catch{remaining.push(publicChange(row))}
        }
        if(!remaining.length){
          try{
            if(!await occupies(move,next,sourceId))throw stale()
            await locked.relocate(id,next,kind,parentOf(rel),basename(rel))
          }catch{}
          if(await occupies(move,rel,sourceId))throw issue('CONFLICT','链接修正未完成，文件已回到原位置；未覆盖检测到的外部修改。')
        }
        return partial(next,remaining)
      }
      return {next,changed:plan.changes.map(publicChange),repaired:plan.links,skipped:plan.skipped}
    })
  }
}
module.exports={createLinkAwareMoves}
