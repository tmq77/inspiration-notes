const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')

async function readRegistry(file){
  let text
  try{text=await fs.readFile(file,'utf8')}
  catch(error){
    if(error.code==='ENOENT')return null
    return {valid:false,roots:[],unreadable:true}
  }
  let rows
  try{rows=JSON.parse(text)}catch{return {valid:false,roots:[]}}
  if(!Array.isArray(rows))return {valid:false,roots:[]}
  const roots=rows.filter(row=>row&&typeof row.id==='string'&&row.id&&
    typeof row.root==='string'&&path.isAbsolute(row.root))
  return {valid:rows.length===roots.length,roots,text}
}

async function publish(file,text,recheck){
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
    const handle=await fs.open(tmp,'wx',0o600)
    try{
      await handle.writeFile(text)
      await handle.sync()
    }finally{await handle.close()}
    if(recheck)await recheck()
    await fs.rename(tmp,file)
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
}

async function saveRegistry(file,roots,recheck){
  await fs.mkdir(path.dirname(file),{recursive:true})
  const text=JSON.stringify(roots)
  await publish(file,text,recheck)
  // Only mirror a successful commit. A relink rejected by recheck must never
  // be brought back on the next launch. Retry a failed mirror at startup.
  try{await publish(file+'.bak',text)}
  catch(error){console.warn('项目登记已保存，未能更新备份。',error.code)}
}

async function loadRegistry(file){
  const backupFile=file+'.bak'
  const [main,backup]=await Promise.all([readRegistry(file),readRegistry(backupFile)])
  if(main?.valid){
    // Older installations have a single registry. Give them a fallback even
    // if they never add or move another project.
    try{
      if(backup?.unreadable)return {roots:main.roots,warning:'项目登记已读取，但无法访问本机备份。请检查应用数据目录的权限。'}
      if(backup?.text!==main.text)await publish(backupFile,main.text)
    }catch{return {roots:main.roots,warning:'项目登记已读取，但无法更新本机备份。请检查应用数据目录的写入权限和可用空间。'}}
    return {roots:main.roots,warning:null}
  }
  if(!main&&!backup)return {roots:[],warning:null}
  if(!backup?.valid){
    return {roots:main?.roots??[],warning:'项目登记文件损坏或无法读取，未找到可用备份。原笔记未修改。未关联项目的本地草稿可在“草稿恢复”中只读查看或另存为 ZIP。'}
  }
  if(main?.unreadable)return {roots:backup.roots,warning:'项目登记无法访问，本次已从备份读取项目。请检查应用数据目录的权限。'}
  try{
    if(main)await fs.copyFile(file,file+'.damaged-'+randomUUID(),fs.constants.COPYFILE_EXCL)
    await publish(file,backup.text)
  }catch{return {roots:backup.roots,warning:'本次已从备份读取项目，未能修复登记文件。请检查应用数据目录的写入权限和可用空间。'}}
  return {roots:backup.roots,warning:'项目登记文件丢失或损坏，已从本机备份恢复。请核对项目列表和待恢复草稿。'}
}

module.exports={loadRegistry,saveRegistry}
