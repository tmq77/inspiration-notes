const path=require('node:path')
const fs=require('node:fs/promises')
const {randomUUID}=require('node:crypto')
const {createWorkspaceZip,previewWorkspaceZip,importWorkspaceZip,limits}=require('./project-transfer.cjs')
const issue=(code,message)=>Object.assign(new Error(message),{code})
const formatDate=()=>{
  const date=new Date()
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}
const zipFilter=[{name:'项目迁移 ZIP',extensions:['zip']}]
function registerProjectTransfer(handle,{workspace,pickArchive,pickDestination,saveArchive,privateRoot,revealArchive}){
  let working=false,pending=null,progress=null,lastExport=null
  async function exclusive(kind,fn){
    if(working)throw issue('INVALID','上一项项目迁移仍在处理。')
    working=true
    const phase=value=>{progress={kind,phase:value}}
    phase(kind==='import'?'validate':'choose')
    try{return await fn(phase)}finally{progress=null;working=false}
  }
  handle('transferProgress',()=>progress)
  handle('transferReveal',async token=>{
    const published=lastExport
    if(typeof token!=='string'||!published||published.token!==token||typeof revealArchive!=='function')
      throw issue('INVALID','只能从刚完成的导出中打开 ZIP 所在位置。')
    const unavailable=()=>issue('REVEAL','ZIP 已移动或改变，无法定位这份导出。')
    const [entry,real]=await Promise.all([fs.lstat(published.file),fs.realpath(published.file)])
      .catch(()=>{throw unavailable()})
    const {identity}=published
    if(published!==lastExport||!entry.isFile()||path.relative(published.file,real)||
      entry.dev!==identity.dev||entry.ino!==identity.ino||entry.size!==identity.size||
      entry.mtimeMs!==identity.mtimeMs||entry.ctimeMs!==identity.ctimeMs)throw unavailable()
    await revealArchive(published.file)
    return true
  })
  handle('transferExport',ids=>exclusive('export',async onPhase=>{
    lastExport=null
    const available=new Set(workspace.projects().map(p=>p.id))
    if(!Array.isArray(ids)||ids.length===0||ids.length>limits.projects||ids.some(id=>!available.has(id))||new Set(ids).size!==ids.length)
      throw issue('INVALID','请选择 1 至 100 个不同的项目。')
    const picked=await saveArchive({title:'导出项目 ZIP',defaultPath:'灵感项目-'+formatDate()+'.zip',filters:zipFilter})
    if(!picked)return null
    const file=path.extname(picked)?picked:picked+'.zip'
    const result=await createWorkspaceZip({workspace,ids,file,privateRoot,onPhase,
      onPublished:typeof revealArchive==='function'?(file,identity)=>{lastExport={file,identity,token:randomUUID()}}:null
    })
    return lastExport?{...result,revealToken:lastExport.token}:result
  }))
  handle('transferInspect',()=>exclusive('inspect',async onPhase=>{
    pending=null
    const file=await pickArchive({title:'选择要导入的项目 ZIP',properties:['openFile'],filters:zipFilter})
    if(!file)return null
    const parent=await pickDestination({title:'选择迁入位置（项目将成为这里的子文件夹）',properties:['openDirectory','createDirectory']})
    if(!parent)return null
    const expected=await previewWorkspaceZip({workspace,file,parent,onPhase})
    const token=randomUUID()
    pending={token,expected,file,parent}
    return {token,archive:path.basename(file),destination:expected.destination,bytes:expected.bytes,projects:expected.projects}
  }))
  handle('transferImport',token=>exclusive('import',async onPhase=>{
    if(typeof token!=='string'||pending?.token!==token)throw issue('INVALID','请先选择 ZIP 和目标位置，并检查导入预览。')
    const {file,parent,expected}=pending
    pending=null
    return importWorkspaceZip({workspace,file,parent,expected,onPhase})
  }))
}
module.exports={registerProjectTransfer}
