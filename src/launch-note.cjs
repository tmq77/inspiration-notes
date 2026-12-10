const fs=require('node:fs/promises')
const path=require('node:path')
const MAX_PENDING=16
const MAX_PATH=4096
const windowsDrive=/^[A-Z]:[\\/]/i
const windowsShare=/^\\\\[^.?!\\/][^\\/]*[\\/][^\\/]+[\\/]/
const altWinChars=/[<>:"|?*]/
const note=/\.md$/i
const pathKey=file=>process.platform==='win32'?file.toLowerCase():file

function launchPath(value,pathApi=path){
  if(typeof value!=='string'||value.length>MAX_PATH||!note.test(value)||/[\x00-\x1f]/.test(value)||!pathApi.isAbsolute(value))return null
  const windows=pathApi===path.win32
  if(windows&&(!(windowsDrive.test(value)||windowsShare.test(value))||altWinChars.test(windowsDrive.test(value)?value.slice(2):value)))return null
  const normalized=pathApi.normalize(value)
  if(normalized.split(pathApi.sep).some(part=>part.toLowerCase()==='.inspiration')||!note.test(normalized))return null
  return normalized
}

function launchNoteArgs(argv,{defaultApp=false,pathApi=path}={}){
  if(!Array.isArray(argv))return []
  // Explorer passes literal absolute paths. The unpackaged Electron command
  // also has an app entry in argv[1]; it is never a launched note.
  return argv.slice(defaultApp?2:1,(defaultApp?2:1)+MAX_PENDING)
    .map(value=>launchPath(value,pathApi)).filter(Boolean)
}

function inside(root,file){
  const relative=path.relative(root,file)
  return relative&&relative!=='..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative)
    ? relative.split(path.sep).join('/') : null
}

async function resolveLaunchNote(file,{workspace,readExternal}){
  const stat=await fs.lstat(file)
  if(!stat.isFile())return {kind:'error',message:'拖入的 Markdown 不是可打开的普通文件。'}
  const canonical=await fs.realpath(file)
  if(pathKey(canonical)!==pathKey(file))
    return {kind:'error',message:'拖入的 Markdown 位置已变化，请拖入实际文件。'}
  const projects=workspace.projects().sort((a,b)=>b.root.length-a.root.length)
  for(const project of projects){
    const rel=inside(project.root,canonical)
    if(!rel)continue
    const resolved=await workspace.resolve(project.id,rel,'file')
    if(pathKey(resolved)!==pathKey(canonical))
      return {kind:'error',message:'拖入的 Markdown 位置已变化，请重新拖入。'}
    return {kind:'project',project,rel}
  }
  return {kind:'read',record:await readExternal(canonical)}
}

function createLaunchNotes(){
  const queue=[],keys=new Set()
  let tail=Promise.resolve()
  return {
    enqueue(paths){
      if(!Array.isArray(paths))return 0
      let count=0
      for(const candidate of paths.slice(0,MAX_PENDING)){
        if(keys.size>=MAX_PENDING)break
        const file=launchPath(candidate)
        if(!file||keys.has(pathKey(file)))continue
        keys.add(pathKey(file));queue.push(file);count++
      }
      return count
    },
    next(deps){
      const result=tail.then(async()=>{
        const file=queue.shift()
        if(!file)return null
        try{return await resolveLaunchNote(file,deps)}
        catch(e){
          const messages={ENOENT:'拖入的 Markdown 已不存在。',EACCES:'没有读取拖入的 Markdown 的权限。',EPERM:'没有读取拖入的 Markdown 的权限。'}
          return {kind:'error',message:messages[e?.code]||(['LIMIT','ENCODING','CONFLICT'].includes(e?.code)?e.message:'无法打开拖入的 Markdown。')}
        }finally{keys.delete(pathKey(file))}
      })
      tail=result.catch(()=>{})
      return result
    }
  }
}

module.exports={launchNoteArgs,createLaunchNotes}
