const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID,createHash}=require('node:crypto')
const {TextDecoder}=require('node:util')
const MAX=8*1024*1024
const hash=b=>createHash('sha256').update(b).digest('hex')
const error=(code,message)=>Object.assign(new Error(message),{code})
const conflict=()=>error('CONFLICT','目标笔记已被修改，未追加。请重新选择后再试。')
async function bounded(file){
  const handle=await fs.open(file,'r')
  try{
    const before=await handle.stat()
    if(before.size>MAX)throw error('LIMIT','目标笔记超过大小限制。')
    const data=Buffer.alloc(before.size+1),{bytesRead}=await handle.read(data,0,data.length,0)
    const after=await handle.stat()
    if(bytesRead!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs)throw conflict()
    return {data:data.subarray(0,bytesRead),stat:before}
  }finally{await handle.close()}
}
function appendNoteToFile(workspace,{id,source,target,base,suffix}){
  return workspace.run(async()=>{
    if(typeof source!=='string'||typeof target!=='string'||source.toLowerCase()===target.toLowerCase()||
       ![source,target].every(p=>/\.md$/i.test(p)&&p.split('/').every(part=>part&&!part.startsWith('.')))||
       typeof base!=='string'||!/^[0-9a-f]{64}$/.test(base)||typeof suffix!=='string'||!suffix.trim()||suffix.includes('\x00')||Buffer.byteLength(suffix)>2*1024*1024)
      throw error('INVALID','选区或目标笔记无效。')
    const from=await workspace.resolve(id,source,'file')
    const file=await workspace.resolve(id,target,'file').catch(err=>{if(err.code==='ENOENT')throw conflict();throw err})
    const old=await bounded(file)
    const fromStat=await fs.stat(from)
    if(from===file||(old.stat.ino&&old.stat.ino===fromStat.ino&&old.stat.dev===fromStat.dev))throw error('INVALID','目标不能是原笔记。')
    if(hash(old.data)!==base)throw conflict()
    const original=new TextDecoder('utf-8',{fatal:true}).decode(old.data)
    const eol=original.includes('\r\n')&&!/(^|[^\r])\n/.test(original)?'\r\n':'\n'
    const next=Buffer.concat([old.data,Buffer.from(suffix.replace(/\r\n?/g,'\n').replace(/\n/g,eol))])
    if(next.length>MAX)throw error('LIMIT','追加后会超过笔记大小上限。')
    const temp=path.join(path.dirname(file),'.inspiration-'+randomUUID()+'.tmp')
    try{
      await fs.writeFile(temp,next,{flag:'wx',mode:old.stat.mode&0o777})
      if(await workspace.resolve(id,target,'file')!==file||hash((await bounded(file)).data)!==base)throw conflict()
      await fs.rename(temp,file)
    }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    return {version:hash(next),text:new TextDecoder().decode(next).replace(/\r\n?/g,'\n')}
  })
}
module.exports={appendNoteToFile}
