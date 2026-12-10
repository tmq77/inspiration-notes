const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')

const TTL=5*60*1000, MAX_TOKENS=16, MAX_ENTRIES=2000, MAX_SAMPLE=5
const problem=(code,message)=>Object.assign(new Error(message),{code})
const invalid=(message='请选择可直接访问的实际项目目录。')=>problem('INVALID',message)
const changed=(message='目录情况已变化，请重新选择并确认。')=>problem('CONFLICT',message)
const missing=code=>code==='ENOENT'||code==='ENOTDIR'
const fold=value=>process.platform==='win32'?value.toLowerCase():value
const samePath=(a,b)=>fold(a)===fold(b)
function within(root,target){
  const rel=path.relative(fold(root),fold(target))
  return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)
}
const overlaps=(a,b)=>within(a,b)||within(b,a)

function directoryIdentity(stat){
  return [String(stat.dev),String(stat.ino),String(stat.birthtimeNs)]
}
function sameIdentity(a,b){
  return Array.isArray(a)&&a.length===3&&a[1]!=='0'&&a.every((value,i)=>value===b[i])
}
async function lstat(file){
  try{return await fs.lstat(file,{bigint:true})}
  catch(e){if(missing(e.code))return null;throw e}
}
async function assertUnavailable(root){
  if(await lstat(root))throw changed('原项目位置仍可访问或已被占用，未更改项目登记。')
}
async function inspectDirectory(picked){
  if(typeof picked!=='string'||!path.isAbsolute(picked)||picked.includes('\0'))throw invalid()
  const root=path.normalize(picked.replace(/[\\/]$/u,'')||picked)
  // For paths that are volume roots keep the separator (C:\\, \\\\server\\share\\).
  const normalized=samePath(picked,path.parse(picked).root)?path.parse(picked).root:root
  const stat=await lstat(normalized)
  if(!stat?.isDirectory()||stat.isSymbolicLink())throw invalid()
  const real=await fs.realpath(normalized)
  if(!samePath(normalized,real))throw invalid()
  return {root:real,stat,identity:directoryIdentity(stat)}
}
async function samples(root){
  const queued=[''],sample=[]
  let count=0
  scan: for(let i=0;i<queued.length;i++){
    const rel=queued[i]
    const absolute=path.join(root,rel)
    let dir
    try{dir=await fs.opendir((await inspectDirectory(absolute)).root)}
    catch(e){if(!rel)throw e;continue}
    for await(const entry of dir){
      if(++count>MAX_ENTRIES)break scan
      if(entry.name.startsWith('.')||entry.isSymbolicLink())continue
      const candidate=rel?rel+'/'+entry.name:entry.name
      if(candidate.length>4096)continue
      if(entry.isDirectory())queued.push(candidate)
      else if(entry.isFile()&&/\.md$/i.test(entry.name)){
        sample.push(candidate)
        if(sample.length>=MAX_SAMPLE)break scan
      }
    }
  }
  return sample.sort((a,b)=>a.localeCompare(b))
}
async function hasProjectSettings(root){
  try{
    const {root:meta}=await inspectDirectory(path.join(root,'.inspiration'))
    const file=path.join(meta,'project.json')
    const stat=await lstat(file)
    return Boolean(stat?.isFile()&&!stat.isSymbolicLink()&&stat.size<=131072n&&samePath(await fs.realpath(file),file))
  }catch(e){if(e.code==='INVALID'||missing(e.code))return false;throw e}
}

function createProjectRelink(workspace){
  const prepared=new Map()
  function getProject(id){
    const project=workspace.roots.find(p=>p.id===id)
    if(!project)throw invalid('未找到要重新定位的项目。')
    return project
  }
  function validateLocation(project,root){
    if(overlaps(path.dirname(workspace.settings),root))
      throw invalid('不能选择包含应用数据目录或位于其中的目录。')
    if(workspace.roots.some(p=>p.id!==project.id&&overlaps(p.root,root)))
      throw changed('新位置与另一个已登记项目重叠，请选择正确的项目根目录。')
  }
  async function unchanged(s,root){
    const current=await inspectDirectory(root).catch(e=>{if(e.code==='INVALID'||missing(e.code))throw changed();throw e})
    // If an underlying filesystem does not expose an inode, fail closed on a
    // timestamp change instead of treating every directory as the same one.
    if(!sameIdentity(current.identity,s.identity)&&(s.identity[1]!=='0'||current.identity[1]!=='0'
      ||current.stat.dev!==s.stat.dev||current.stat.birthtimeNs!==s.stat.birthtimeNs
      ||current.stat.ctimeNs!==s.stat.ctimeNs||current.stat.mtimeNs!==s.stat.mtimeNs))throw changed()
    return current
  }
  return {
    preview:(id,picked)=>workspace.run(async()=>{
      const project=getProject(id)
      await assertUnavailable(project.root)
      const record=await inspectDirectory(picked)
      validateLocation(project,record.root)
      const sameDirectory=sameIdentity(project.rootIdentity,record.identity)
      const [sample,settings]=await Promise.all([samples(record.root),hasProjectSettings(record.root)])
      if(!sameDirectory&&!sample.length&&!settings)
        throw invalid('没有找到可核对的 Markdown 笔记或项目设置，请选择原项目迁移后的完整目录。')
      await unchanged(record,record.root)
      const token=randomUUID()
      const preview={token,previousRoot:project.root,root:record.root,sameDirectory,sample,hasProjectSettings:settings}
      for(const [k,v] of prepared){if(v.expiry<Date.now()||v.id===id)prepared.delete(k)}
      if(prepared.size>=MAX_TOKENS)prepared.delete(prepared.keys().next().value)
      prepared.set(token,{id,preview,record,expiry:Date.now()+TTL})
      return preview
    }),
    commit:(id,token)=>workspace.run(async()=>{
      const request=prepared.get(token)
      if(!request||request.id!==id||Date.now()>request.expiry)throw changed('确认已失效，请重新选择项目目录。')
      prepared.delete(token)
      const {preview,record}=request
      const project=getProject(id)
      const verify=async()=>{
        if(!samePath(project.root,preview.previousRoot))throw changed()
        await assertUnavailable(project.root)
        validateLocation(project,preview.root)
        await unchanged(record,preview.root)
      }
      await verify()
      const updated={...project,root:record.root,rootIdentity:record.identity}
      await workspace.persistRoots(workspace.roots.map(p=>p===project?updated:p),verify)
      return workspace.projects().find(p=>p.id===id)
    })
  }
}
module.exports={createProjectRelink,directoryIdentity}
