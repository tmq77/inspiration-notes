const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {createWorkspaceZip,previewWorkspaceZip,importWorkspaceZip,limits}=require('./project-transfer.cjs')
const issue=(code,message)=>Object.assign(new Error(message),{code})
const formatDate=()=>{
  const date=new Date()
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
}
const zipFilter=[{name:'项目迁移 ZIP',extensions:['zip']}]
function registerProjectTransfer(handle,{workspace,pickArchive,pickDestination,saveArchive,privateRoot}){
  let working=false,pending=null
  async function exclusive(fn){
    if(working)throw issue('INVALID','上一项项目迁移仍在处理。')
    working=true
    try{return await fn()}finally{working=false}
  }
  handle('transferExport',ids=>exclusive(async()=>{
    const available=new Set(workspace.projects().map(p=>p.id))
    if(!Array.isArray(ids)||ids.length===0||ids.length>limits.projects||ids.some(id=>!available.has(id))||new Set(ids).size!==ids.length)
      throw issue('INVALID','请选择 1 至 100 个不同的项目。')
    const picked=await saveArchive({title:'导出项目 ZIP',defaultPath:'灵感项目-'+formatDate()+'.zip',filters:zipFilter})
    if(!picked)return null
    const file=path.extname(picked)?picked:picked+'.zip'
    return createWorkspaceZip({workspace,ids,file,privateRoot})
  }))
  handle('transferInspect',()=>exclusive(async()=>{
    pending=null
    const file=await pickArchive({title:'选择要导入的项目 ZIP',properties:['openFile'],filters:zipFilter})
    if(!file)return null
    const parent=await pickDestination({title:'选择迁入位置（项目将成为这里的子文件夹）',properties:['openDirectory','createDirectory']})
    if(!parent)return null
    const expected=await previewWorkspaceZip({workspace,file,parent})
    const token=randomUUID()
    pending={token,expected,file,parent}
    return {token,archive:path.basename(file),destination:expected.destination,bytes:expected.bytes,projects:expected.projects}
  }))
  handle('transferImport',token=>exclusive(async()=>{
    if(typeof token!=='string'||pending?.token!==token)throw issue('INVALID','请先选择 ZIP 和目标位置，并检查导入预览。')
    const {file,parent,expected}=pending
    pending=null
    return importWorkspaceZip({workspace,file,parent,expected})
  }))
}
module.exports={registerProjectTransfer}
