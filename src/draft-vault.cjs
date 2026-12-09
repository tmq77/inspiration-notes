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
  return {base:s.base,text:s.text,version:s.version,mode:s.mode,images:checked.map(a=>({name:a.name,data:a.bytes.toString('base64')}))}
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
  async #header(file){
    const h=await fs.open(file,'r')
    try{
      const stat=await h.stat()
      if(!stat.isFile()||stat.size>RECORD)throw invalid()
      const buf=Buffer.alloc(HEADER)
      const {bytesRead}=await h.read(buf,0,buf.length,0)
      const eol=buf.subarray(0,bytesRead).indexOf(10)
      if(eol<0)throw invalid()
      const m=JSON.parse(buf.toString('utf8',0,eol))
      if(!validProject(m?.project)||!validRel(m.rel)||keyOf(m.project,m.rel)!==path.basename(file)||
         m.v!==1||!Number.isFinite(m.updated)||!Number.isInteger(m.images)||m.images<0||m.images>12)throw invalid()
      return {project:m.project,rel:m.rel,updated:m.updated,images:m.images}
    }finally{await h.close()}
  }
  list(){
    return this.#queue(async()=>{
      await this.#cleanTemps()
      const rows=[]
      for(const f of await this.#files()){
        try{
          const x=await this.#header(path.join(this.#dir,f.name))
          if(this.#known(x.project))rows.push(x)
        }catch{/* A damaged snapshot never blocks other recoveries. */}
      }
      return rows.sort((a,b)=>b.updated-a.updated)
    })
  }
  get(id,rel){
    return this.#queue(async()=>{
      const file=this.#file(id,rel),stat=await fs.lstat(file)
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size>RECORD)throw invalid()
      await this.#header(file)
      const body=await fs.readFile(file,'utf8')
      return sanitize(JSON.parse(body.slice(body.indexOf('\n')+1)))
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
function registerDraftActions(handle,vault){
  for(const [wire,method] of [['draftList','list'],['draftGet','get'],['draftPut','put'],['draftRemove','remove']])
    handle(wire,(...args)=>vault[method](...args))
}
module.exports={DraftVault,registerDraftActions}
