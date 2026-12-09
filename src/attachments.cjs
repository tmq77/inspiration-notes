const fs=require('node:fs/promises')
const path=require('node:path')
const IMAGE_MAX=6*1024*1024
const DRAFT_MAX=24*1024*1024
const MAX_IMAGES=12
const NAME=/^img-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(png|jpg|webp|gif)$/
const bad=(message='图片无效、超出限制，或未被当前笔记引用。')=>Object.assign(new Error(message),{code:'IMAGE'})
function isFormat(b,ext){
  if(ext==='png')return b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
  if(ext==='jpg')return b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255
  if(ext==='gif')return b.length>=13&&['GIF87a','GIF89a'].includes(b.toString('ascii',0,6))
  return ext==='webp'&&b.length>=20&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'
}
function validateAttachments(items,text){
  if(!Array.isArray(items)||items.length>MAX_IMAGES)throw bad()
  const names=new Set()
  let size=0
  return items.map(item=>{
    const match=typeof item?.name==='string'&&NAME.exec(item.name)
    if(!match||names.has(item.name)||!(item.bytes instanceof Uint8Array)||item.bytes.byteLength>IMAGE_MAX)throw bad()
    const target='assets/'+item.name
    if(![']('+target+')',']('+target+' ','](<'+target+'>'].some(mark=>text.includes(mark)))throw bad()
    names.add(item.name);size+=item.bytes.byteLength
    if(size>DRAFT_MAX)throw bad('当前笔记待保存的图片超出 24 MiB。')
    const bytes=Buffer.from(item.bytes)
    if(!isFormat(bytes,match[1]))throw bad('图片内容不符合受支持的格式。')
    return {name:item.name,bytes}
  })
}
async function writeAttachments(items,noteFile,resolveAssets,rollback){
  if(!items.length)return
  const dir=path.join(path.dirname(noteFile),'assets')
  let dirStat
  try{await fs.mkdir(dir);dirStat=await fs.lstat(dir,{bigint:true})}
  catch(e){if(e.code!=='EEXIST')throw e}
  if(dirStat)rollback.push(async()=>{
    try{
      const now=await fs.lstat(dir,{bigint:true})
      if(now.isDirectory()&&now.ino===dirStat.ino&&now.dev===dirStat.dev)await fs.rmdir(dir)
    }catch{}
  })
  if(await resolveAssets()!==dir)throw bad()
  for(const item of items){
    if(await resolveAssets()!==dir)throw bad()
    const file=path.join(dir,item.name)
    const handle=await fs.open(file,'wx')
    try{
      const opened=await handle.stat({bigint:true})
      rollback.push(async()=>{
        try{
          if(await resolveAssets()!==dir)return
          const now=await fs.lstat(file,{bigint:true})
          if(!now.isFile()||now.ino!==opened.ino||now.dev!==opened.dev)return
          const bytes=await fs.readFile(file)
          if(bytes.length<=item.bytes.length&&bytes.equals(item.bytes.subarray(0,bytes.length)))await fs.unlink(file)
        }catch{}
      })
      await handle.writeFile(item.bytes)
    }finally{await handle.close()}
  }
}
module.exports={validateAttachments,writeAttachments}
