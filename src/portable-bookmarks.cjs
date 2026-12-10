const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder}=require('node:util')
const limit=256*1024
const issue=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>issue('INVALID','书签配置无效，未改动原文件。')
const conflict=()=>issue('CONFLICT','书签已在磁盘上发生变化，请重新打开书签后再试。')
const absent=e=>e.code==='ENOENT'
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function cleanAnchor(anchor){
  if(!anchor||!Number.isSafeInteger(anchor.at)||anchor.at<0||
    typeof anchor.before!=='string'||anchor.before.length>48||
    typeof anchor.after!=='string'||anchor.after.length>48||
    typeof anchor.stamp!=='string'||!/^\d+:-?\d+:-?\d+$/.test(anchor.stamp)||anchor.stamp.length>48||
    typeof anchor.unique!=='boolean')throw invalid()
  const {at,before,after,stamp,unique}=anchor
  return {at,before,after,stamp,unique}
}
function cleanMarks(marks){
  if(!Array.isArray(marks)||marks.length>100)throw invalid()
  const ids=new Set()
  return marks.map(mark=>{
    if(!mark||typeof mark.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(mark.id)||ids.has(mark.id)||
      typeof mark.name!=='string'||!mark.name.trim()||mark.name.length>60||!['split','visual'].includes(mark.kind))throw invalid()
    const {id,name,kind}=mark
    ids.add(id)
    return {id,name,kind,anchor:cleanAnchor(mark.anchor),...(mark.raw==null?{}:{raw:cleanAnchor(mark.raw)})}
  })
}
function sidecarRel(rel){
  if(typeof rel!=='string'||!/^.+\.md$/i.test(rel))throw invalid()
  const name=path.posix.basename(rel)+'.bookmarks.json'
  if(name.length>255||Buffer.byteLength(name)>255)throw issue('LIMIT','此笔记文件名太长，无法添加书签。')
  const dir=(rel.includes('/')?rel.slice(0,rel.lastIndexOf('/'))+'/':'')+'assets'
  return {name,dir,rel:dir+'/'+name}
}
async function maybe(promise){
  return promise.catch(e=>{if(absent(e))return null;throw e})
}
async function ensureDir(workspace,id,dir){
  const parent=await workspace.resolve(id,dir.includes('/')?dir.slice(0,dir.lastIndexOf('/')):'','dir')
  await fs.mkdir(path.join(parent,'assets')).catch(e=>{if(e.code!=='EEXIST')throw e})
  return workspace.resolve(id,dir,'dir')
}
async function readUnlocked(workspace,id,note){
  await workspace.resolve(id,note,'file')
  const side=sidecarRel(note)
  const file=await maybe(workspace.resolve(id,side.rel,'file'))
  if(!file)return {version:null,marks:[]}
  const handle=await fs.open(file,'r')
  let buffer
  try{
    const stat=await handle.stat()
    if(!stat.isFile()||stat.size>limit)throw invalid()
    buffer=Buffer.alloc(stat.size+1)
    const {bytesRead}=await handle.read(buffer,0,buffer.length,0)
    if(bytesRead!==stat.size)throw conflict()
    buffer=buffer.subarray(0,bytesRead)
  }finally{await handle.close()}
  let data
  try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer))}catch{throw invalid()}
  if(data?.schemaVersion!==1)throw invalid()
  return {version:hash(buffer),marks:cleanMarks(data.marks)}
}
const readBookmarks=(ws,id,note)=>ws.run(()=>readUnlocked(ws,id,note))
function writeBookmarks(ws,id,note,expected,marks){
  return ws.run(async()=>{
    if(expected!==null&&(typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)))throw invalid()
    const clean=cleanMarks(marks),bytes=Buffer.from(JSON.stringify({schemaVersion:1,marks:clean},null,2)+'\n')
    if(bytes.length>limit)throw invalid()
    if((await readUnlocked(ws,id,note)).version!==expected)throw conflict()
    const side=sidecarRel(note),folder=await ensureDir(ws,id,side.dir)
    if(expected===null)await ws.writeNew(folder,side.name,bytes)
    else{
      const file=await ws.resolve(id,side.rel,'file'),temp=path.join(folder,'.inspiration-'+randomUUID()+'.tmp')
      try{
        await fs.writeFile(temp,bytes,{flag:'wx',mode:(await fs.stat(file)).mode&0o777})
        if((await readUnlocked(ws,id,note)).version!==expected)throw conflict()
        await fs.rename(temp,file)
      }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    }
    return {version:hash(bytes),marks:clean}
  })
}
async function moveNoteWithBookmarks(ws,id,oldRel,nextRel,source,dest){
  // Existing notes with exceptionally long filenames can still be moved when they
  // cannot have a corresponding sidecar.
  const optionalSide=rel=>{try{return sidecarRel(rel)}catch(e){if(e.code==='LIMIT')return null;throw e}}
  const fromSide=optionalSide(oldRel),toSide=optionalSide(nextRel)
  const file=fromSide?await maybe(ws.resolve(id,fromSide.rel,'file')):null
  if(toSide){
    const target=await maybe(ws.resolve(id,toSide.rel,'file'))
    if(target)throw issue('EEXIST','目标位置已有书签配置，未移动笔记。')
  }
  if(!file){await ws.moveNoReplace(source,dest);return}
  if(!toSide)sidecarRel(nextRel)
  if(await maybe(fs.lstat(dest)))throw issue('EEXIST','目标位置已有同名文件，未移动笔记。')
  const folder=await ensureDir(ws,id,toSide.dir),target=path.join(folder,toSide.name)
  await ws.moveNoReplace(file,target)
  try{await ws.moveNoReplace(source,dest)}
  catch(e){
    try{await ws.moveNoReplace(target,file)}
    catch{throw issue('CONFLICT','移动笔记失败，书签未覆盖任何文件，但保留在目标 assets 目录。')}
    throw e
  }
}
function registerPortableBookmarks(handle,{workspace}){
  handle('bookmarkRead',(id,note)=>readBookmarks(workspace,id,note))
  handle('bookmarkWrite',(id,note,version,marks)=>writeBookmarks(workspace,id,note,version,marks))
}
module.exports={readBookmarks,writeBookmarks,moveNoteWithBookmarks,registerPortableBookmarks}
