const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {validateAttachments}=require('./attachments.cjs')
const HEADER=16384, TEXT_LIMIT=8*1024*1024, IMAGE_B64=32*1024*1024, RECORD=64*1024*1024
const failure=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>failure('INVALID','草稿记录无效或不存在。')
const validProject=id=>typeof id==='string'&&id.length>0&&id.length<=200&&!/[\x00-\x1f]/.test(id)
function validRel(rel){
  return typeof rel==='string'&&rel.length<=4096&&/\.md$/i.test(rel)&&rel.split('/').every(part=>part.length>0&&part.length<=255&&part!=='.'&&part!=='..'&&!/[<>:"\\|?*\x00-\x1f]/.test(part)&&!/[. ]$/.test(part))
}
const keyOf=(id,rel)=>createHash('sha256').update(JSON.stringify([id,rel])).digest('hex')+'.draft'
function sanitize(s){
  if(!s||typeof s.base!=='string'||typeof s.text!=='string'||s.text===s.base||
      typeof s.version!=='string'||!/^[a-f0-9]{64}$/.test(s.version)||
      (s.identity!==undefined&&(typeof s.identity!=='string'||!/^[a-f0-9]{64}$/.test(s.identity)))||
      !['visual','split'].includes(s.mode)||!Array.isArray(s.images))throw invalid()
  if(Buffer.byteLength(s.base)>TEXT_LIMIT||Buffer.byteLength(s.text)>TEXT_LIMIT)throw failure('LIMIT','草稿正文超出 8 MiB 限制。')
  if(s.images.length>12)throw failure('IMAGE','草稿图片数量超过限制。')
  let size=0
  const items=s.images.map(a=>{
    if(typeof a?.name!=='string'||typeof a.data!=='string'||a.data.length>8*1024*1024||
      (size+=a.data.length)>IMAGE_B64)throw failure('IMAGE','备份图片超出限制或无效。')
    const bytes=Buffer.from(a.data,'base64')
    if(bytes.toString('base64')!==a.data)throw failure('IMAGE','备份图片编码无效。')
    return {name:a.name,bytes}
  })
  const checked=validateAttachments(items,s.text)
  return {base:s.base,text:s.text,version:s.version,mode:s.mode,...(s.identity?{identity:s.identity}:{}),images:checked.map(a=>({name:a.name,data:a.bytes.toString('base64')}))}
}
class DraftVault{
  #dir
  #known
  #tail=Promise.resolve()
  #count
  #budget
  constructor(dir,known,{recordLimit=100,byteLimit=256*1024*1024}={}){
    this.#dir=dir;this.#known=known;this.#count=recordLimit;this.#budget=byteLimit
  }
  #queue(fn){
    const result=this.#tail.then(fn);this.#tail=result.catch(()=>{});return result
  }
  #file(id,rel){
    if(!validProject(id)||!this.#known(id)||!validRel(rel))throw invalid()
    return path.join(this.#dir,keyOf(id,rel))
  }
  async #files(){
    try{return (await fs.readdir(this.#dir,{withFileTypes:true})).filter(x=>x.isFile()&&/^[a-f0-9]{64}\.draft$/.test(x.name))}
    catch(e){if(e.code==='ENOENT')return [];throw e}
  }
  async #cleanTemps(){
    let files
    try{files=await fs.readdir(this.#dir,{withFileTypes:true})}
    catch(e){if(e.code==='ENOENT')return;throw e}
    for(const f of files){
      if(f.isFile()&&/^[a-f0-9]{64}\.draft\.[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.tmp$/.test(f.name))
        await fs.rm(path.join(this.#dir,f.name),{force:true}).catch(()=>{})
    }
  }
  async #record(file,full=false){
    const before=await fs.lstat(file,{bigint:true})
    if(!before.isFile()||before.nlink!==1n||before.size>RECORD)throw invalid()
    const h=await fs.open(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0))
    try{
      // Validate the header and payload from one bounded handle, even when
      // the original project is no longer available for cross-checking.
      const stat=await h.stat({bigint:true})
      if(!stat.isFile()||stat.nlink!==1n||stat.dev!==before.dev||stat.ino!==before.ino||stat.size>RECORD)throw invalid()
      const size=Number(stat.size),buf=Buffer.alloc(full?size+1:Math.min(size,HEADER))
      let total=0
      while(total<buf.length){
        const {bytesRead}=await h.read(buf,total,buf.length-total,total)
        if(!bytesRead)break
        total+=bytesRead
      }
      const eol=buf.subarray(0,Math.min(total,HEADER)).indexOf(10)
      if(eol<0)throw invalid()
      const m=JSON.parse(buf.toString('utf8',0,eol))
      if(!validProject(m?.project)||!validRel(m.rel)||keyOf(m.project,m.rel)!==path.basename(file)||
         m.v!==1||!Number.isFinite(m.updated)||!Number.isInteger(m.images)||m.images<0||m.images>12)throw invalid()
      if(!full)return {project:m.project,rel:m.rel,updated:m.updated,images:m.images}
      const after=await h.stat({bigint:true})
      if(total!==size||after.mtimeNs!==stat.mtimeNs||after.ctimeNs!==stat.ctimeNs)throw invalid()
      const doc=sanitize(JSON.parse(buf.toString('utf8',eol+1,total)))
      if(doc.images.length!==m.images)throw invalid()
      return doc
    }catch(error){
      if(error instanceof SyntaxError)throw invalid()
      throw error
    }finally{await h.close()}
  }
  list({includeOrphans=false}={}){
    return this.#queue(async()=>{
      await this.#cleanTemps()
      const rows=[]
      for(const f of await this.#files()){
        try{
          const x=await this.#record(path.join(this.#dir,f.name))
          if(this.#known(x.project))rows.push(x)
          else if(includeOrphans)rows.push({...x,orphan:true})
        }catch{/* A damaged snapshot never blocks other recoveries. */}
      }
      return rows.sort((a,b)=>b.updated-a.updated)
    })
  }
  get(id,rel){
    return this.#queue(()=>this.#record(this.#file(id,rel),true))
  }
  getOrphan(id,rel){
    return this.#queue(async()=>{
      if(!validProject(id)||this.#known(id)||!validRel(rel))throw invalid()
      return this.#record(path.join(this.#dir,keyOf(id,rel)),true)
    })
  }
  put(id,rel,raw){
    return this.#queue(async()=>{
      const file=this.#file(id,rel),doc=sanitize(raw)
      const header=JSON.stringify({v:1,project:id,rel,updated:Date.now(),images:doc.images.length})
      const body=header+'\n'+JSON.stringify(doc),cost=Buffer.byteLength(body)
      if(Buffer.byteLength(header)>=HEADER||cost>RECORD)throw failure('LIMIT','该草稿备份超出单篇限制。')
      await fs.mkdir(this.#dir,{recursive:true})
      const other=(await this.#files()).filter(x=>x.name!==path.basename(file))
      let used=0
      if(other.length>=this.#count)throw failure('LIMIT','草稿备份已满，请先恢复或放弃旧草稿。')
      for(const f of other)used+=(await fs.stat(path.join(this.#dir,f.name))).size
      if(used+cost>this.#budget)throw failure('LIMIT','草稿备份空间已满，请先处理已有草稿。')
      const tmp=file+'.'+randomUUID()+'.tmp'
      try{
        const h=await fs.open(tmp,'wx',0o600)
        try{await h.writeFile(body);await h.sync()}finally{await h.close()}
        await fs.rename(tmp,file)
      }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
      return true
    })
  }
  remove(id,rel){
    return this.#queue(async()=>{await fs.rm(this.#file(id,rel),{force:true});return true})
  }
}
function registerDraftActions(handle,vault,{saveArchive,privateRoot}={}){
  handle('draftList',()=>vault.list({includeOrphans:true}))
  for(const [wire,method] of [['draftGet','get'],['draftPut','put'],['draftRemove','remove']])
    handle(wire,(...args)=>vault[method](...args))
  handle('draftOrphanRead',async(id,rel)=>{
    const {text}=await vault.getOrphan(id,rel)
    return {text}
  })
  let exporting=false
  handle('draftOrphanExport',async(id,rel)=>{
    if(exporting||!saveArchive||!privateRoot)throw invalid()
    exporting=true
    try{
      const doc=await vault.getOrphan(id,rel)
      const picked=await saveArchive({title:'另存草稿和暂存图片',defaultPath:'恢复的笔记.zip',filters:[{name:'草稿 ZIP',extensions:['zip']}]})
      if(!picked)return null
      const {publishDraftArchive}=require('./note-share.cjs')
      return await publishDraftArchive(doc,picked,privateRoot)
    }finally{exporting=false}
  })
}
module.exports={DraftVault,registerDraftActions}
