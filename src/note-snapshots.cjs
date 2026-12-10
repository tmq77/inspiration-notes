const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder}=require('node:util')

const MAX_NOTE=8*1024*1024
const MAX_PER_NOTE=50
const SNAPSHOT_DIR='.inspiration-snapshots'
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const digest=/^[a-f0-9]{64}$/
const issue=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>issue('INVALID','笔记快照或名称无效。')
const corrupt=()=>issue('INVALID','快照文件不完整或已损坏。原笔记未修改。')
const conflict=()=>issue('CONFLICT','磁盘上的笔记或快照已发生变化，请重新打开后再试。')
const hash=value=>createHash('sha256').update(value).digest('hex')
const normalized=(base,rel)=>base?base+'/'+rel:rel
const parentOf=rel=>path.posix.dirname(rel)==='.'?'':path.posix.dirname(rel)
const optional=p=>p.catch(error=>{if(error.code==='ENOENT')return null;throw error})
const sameStat=(a,b)=>a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs

function noteRel(rel){
  if(typeof rel!=='string'||!rel.toLowerCase().endsWith('.md'))throw invalid()
  return rel
}
function folders(rel){
  const assets=normalized(parentOf(noteRel(rel)),'assets')
  const top=assets+'/'+SNAPSHOT_DIR
  const leaf=hash(path.posix.basename(rel))
  return {chain:[assets,top,top+'/'+leaf],top,leaf,rel:top+'/'+leaf}
}
async function canonicalNote(ws,id,rel){
  const file=await ws.resolve(id,noteRel(rel),'file')
  const actual=process.platform==='win32'?await fs.realpath(file):file
  const root=ws.projects().find(p=>p.id===id)?.root
  const canonical=path.relative(root,actual).split(path.sep).join('/')
  return {rel:noteRel(canonical),file}
}
async function ensureDirs(ws,id,levels){
  let folder=await ws.resolve(id,parentOf(levels[0]),'dir')
  for(const rel of levels){
    const child=path.join(folder,path.posix.basename(rel))
    await fs.mkdir(child).catch(error=>{if(error.code!=='EEXIST')throw error})
    folder=await ws.resolve(id,rel,'dir')
  }
  return folder
}
async function readBytes(ws,id,rel,max){
  const file=await ws.resolve(id,rel,'file')
  const before=await fs.lstat(file,{bigint:true})
  if(!before.isFile()||before.isSymbolicLink()||before.size>BigInt(max))throw issue('LIMIT','文件超出了快照大小限制。')
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0))
  try{
    if(!sameStat(before,await handle.stat({bigint:true})))throw conflict()
    const data=Buffer.alloc(Number(before.size))
    let at=0
    while(at<data.length){
      const {bytesRead}=await handle.read(data,at,data.length-at,at)
      if(!bytesRead)throw conflict()
      at+=bytesRead
    }
    if(!sameStat(before,await handle.stat({bigint:true}))||
      file!==await ws.resolve(id,rel,'file')||!sameStat(before,await fs.lstat(file,{bigint:true})))throw conflict()
    return data
  }finally{await handle.close()}
}
function utf8(buffer){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buffer)}catch{throw corrupt()}
}
function titleOf(value){
  if(typeof value!=='string'||!value.trim()||value.trim().length>80||/[\x00-\x1f\x7f]/.test(value))throw invalid()
  return value.trim()
}
function fileName(value){
  if(typeof value!=='string')throw invalid()
  const clean=value.trim()
  const name=/\.md$/i.test(clean)?clean:clean+'.md'
  if(!clean||clean.startsWith('.')||/[. ]$/.test(clean)||/[<>:"/\\|?*\x00-\x1f\x7f]/.test(name)||Buffer.byteLength(name)>255||
    /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(?:\.|$)/i.test(name))throw invalid()
  return name
}
async function readRecord(ws,id,base,snapshotId){
  if(typeof snapshotId!=='string'||!uuid.test(snapshotId))throw invalid()
  const snapshot=base+'/'+snapshotId
  const data=await readBytes(ws,id,snapshot+'/meta.json',4096)
  let meta
  try{meta=JSON.parse(utf8(data))}catch{throw corrupt()}
  if(meta?.schema!==1||!Number.isSafeInteger(meta.bytes)||meta.bytes<0||meta.bytes>MAX_NOTE||
    typeof meta.version!=='string'||!digest.test(meta.version)||typeof meta.createdAt!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(meta.createdAt)||!Number.isFinite(Date.parse(meta.createdAt)))throw corrupt()
  const title=titleOf(meta.title)
  return {row:{snapshotId,title,createdAt:meta.createdAt,bytes:meta.bytes},snapshot,version:meta.version}
}
async function listRows(ws,id,base){
  const folder=await optional(ws.resolve(id,base,'dir'))
  if(!folder)return []
  const rows=[]
  for await(const entry of await fs.opendir(folder)){
    if(!uuid.test(entry.name))continue
    if(!entry.isDirectory()||entry.isSymbolicLink())throw corrupt()
    if(rows.length>=MAX_PER_NOTE)throw issue('LIMIT','此笔记的快照数量超出限制。')
    rows.push((await readRecord(ws,id,base,entry.name)).row)
  }
  return rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.snapshotId.localeCompare(a.snapshotId))
}
async function readSnapshot(ws,id,rel,snapshotId){
  const note=await canonicalNote(ws,id,rel)
  const {row,snapshot,version}=await readRecord(ws,id,folders(note.rel).rel,snapshotId)
  const raw=await readBytes(ws,id,snapshot+'/source',MAX_NOTE)
  if(raw.length!==row.bytes||hash(raw)!==version)throw corrupt()
  return {row,raw,text:utf8(raw).replace(/\r\n?/g,'\n'),rel:note.rel}
}
function createNoteSnapshots(ws){
  return {
    list:({id,rel})=>ws.run(async()=>{
      const note=await canonicalNote(ws,id,rel)
      return listRows(ws,id,folders(note.rel).rel)
    }),
    create:({id,rel,base,title})=>ws.run(async()=>{
      if(typeof base!=='string'||!digest.test(base))throw invalid()
      title=titleOf(title)
      const note=await canonicalNote(ws,id,rel), side=folders(note.rel)
      const raw=await readBytes(ws,id,note.rel,MAX_NOTE)
      if(hash(raw)!==base)throw conflict()
      utf8(raw)
      const rows=await listRows(ws,id,side.rel)
      if(rows.length>=MAX_PER_NOTE)throw issue('LIMIT','每篇笔记最多可保存 50 个版本快照。')
      const folder=await ensureDirs(ws,id,side.chain)
      const snapshotId=randomUUID(),createdAt=new Date().toISOString()
      const temp=path.join(folder,'.inspiration-'+randomUUID()+'.tmp')
      await fs.mkdir(temp)
      try{
        await fs.writeFile(path.join(temp,'source'),raw,{flag:'wx'})
        await fs.writeFile(path.join(temp,'meta.json'),JSON.stringify({schema:1,title,createdAt,bytes:raw.length,version:base})+'\n',{flag:'wx'})
        if(folder!==await ws.resolve(id,side.rel,'dir')||hash(await readBytes(ws,id,note.rel,MAX_NOTE))!==base)throw conflict()
        await ws.moveNoReplace(temp,path.join(folder,snapshotId))
      }finally{await fs.rm(temp,{recursive:true,force:true}).catch(()=>{})}
      return {snapshotId,title,createdAt,bytes:raw.length}
    }),
    read:({id,rel,snapshotId})=>ws.run(async()=>{
      const {row,text}=await readSnapshot(ws,id,rel,snapshotId)
      return {...row,text}
    }),
    restore:({id,rel,snapshotId,name})=>ws.run(async()=>{
      const next=fileName(name)
      const result=await readSnapshot(ws,id,rel,snapshotId)
      const parent=parentOf(result.rel)
      const dir=await ws.resolve(id,parent,'dir')
      await ws.writeNew(dir,next,result.raw)
      return {rel:normalized(parent,next)}
    })
  }
}

// Runs inside Workspace's relocation queue. A containing folder carries this
// hidden sidecar itself; for one note move it explicitly and restore on failure.
async function moveWithNoteSnapshots(ws,id,rel,next,performMove){
  if(rel===next)return performMove()
  const {rel:canonical}=await canonicalNote(ws,id,rel)
  const from=folders(canonical), to=folders(next)
  if(from.rel===to.rel)return performMove()
  const existing=await optional(ws.resolve(id,from.rel,'dir'))
  const occupied=await optional(ws.resolve(id,to.rel,'dir'))
  if(occupied)throw issue('EEXIST','目标位置已有笔记快照，未移动原笔记。')
  if(!existing)return performMove()
  const folder=await ensureDirs(ws,id,to.chain.slice(0,-1)), target=path.join(folder,to.leaf)
  await ws.moveNoReplace(existing,target)
  try{return await performMove()}
  catch(error){
    try{await ws.moveNoReplace(target,existing)}
    catch{throw issue('CONFLICT','移动笔记失败，快照保留在目标文件夹的 assets 目录中。')}
    throw error
  }
}

module.exports={createNoteSnapshots,moveWithNoteSnapshots}
