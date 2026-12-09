const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const MAX_NOTE=8*1024*1024,MAX_IMAGE=6*1024*1024,MAX_RECENTS=24
const images=new Map(Object.entries({'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.gif':'gif','.webp':'webp','.bmp':'bmp','.avif':'avif'}))
const isId=x=>typeof x==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(x)
const same=(a,b)=>path.relative(a,b)===''
const note=x=>typeof x==='string'&&/\.md$/i.test(x)
const issue=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>issue('INVALID','只能读取已打开的 Markdown 或其所在目录里的本地链接和图片。')
function allows(root,file){
  const rel=path.relative(root,file)
  return Boolean(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)
}
const absolute=file=>typeof file==='string'&&file.length<=4096&&path.isAbsolute(file)
const publicInfo=({id,file})=>({id,name:path.basename(file),folder:path.basename(path.dirname(file))||path.parse(file).root})
function localPath(row,raw){
  if(typeof raw!=='string'||!raw||raw.length>4096||raw.startsWith('/'))throw invalid()
  const parts=raw.split('/').map(part=>{
    let v
    try{v=decodeURIComponent(part)}catch{throw invalid()}
    if(!v||/[\\/<>:"|?*#\x00-\x1f]/.test(v)||v.toLowerCase()==='.inspiration'||
       (!['.','..'].includes(v)&&/[. ]$/.test(v)))throw invalid()
    return v
  })
  const file=path.resolve(path.dirname(row.file),...parts)
  if(!allows(row.root,file))throw invalid()
  return file
}
async function regular(root,file){
  if(!allows(root,file))throw invalid()
  const [real,entry]=await Promise.all([fs.realpath(file),fs.lstat(file)])
  if(!entry.isFile()||!same(real,file))throw invalid()
  return entry
}
async function read(root,file,max){
  const entry=await regular(root,file)
  const handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
  try{
    const stat=await handle.stat()
    if(!stat.isFile()||stat.dev!==entry.dev||stat.ino!==entry.ino||!same(await fs.realpath(file),file))throw invalid()
    if(stat.size>max)throw issue('LIMIT','文件超出临时阅读的大小限制。')
    const data=Buffer.alloc(stat.size+1)
    let total=0
    while(total<data.length){
      const {bytesRead}=await handle.read(data,total,data.length-total,total)
      if(!bytesRead)break
      total+=bytesRead
    }
    const after=await handle.stat()
    if(total!==stat.size||stat.mtimeMs!==after.mtimeMs||stat.ctimeMs!==after.ctimeMs)throw issue('CONFLICT','读取期间文件已变化，请重新打开。')
    return data.subarray(0,total)
  }finally{await handle.close()}
}
class NoteReader{
  constructor(settingsPath){
    this.settingsPath=settingsPath;this.rows=[];this.queue=this.load()
  }
  async load(){
    try{
      const stat=await fs.stat(this.settingsPath)
      if(!stat.isFile()||stat.size>256*1024)return
      const value=JSON.parse(await fs.readFile(this.settingsPath,'utf8'))
      if(!Array.isArray(value?.items)||value.version!==1)return
      this.rows=value.items.filter(row=>isId(row?.id)&&absolute(row.root)&&absolute(row.file)&&allows(row.root,row.file)&&note(row.file)).slice(0,MAX_RECENTS)
    }catch{}
  }
  run(fn){
    const job=this.queue.then(fn)
    this.queue=job.catch(()=>{})
    return job
  }
  async save(rows){
    const temp=this.settingsPath+'.'+randomUUID()+'.tmp'
    await fs.mkdir(path.dirname(temp),{recursive:true})
    try{
      await fs.writeFile(temp,JSON.stringify({version:1,items:rows}),{flag:'wx',mode:0o600})
      await fs.rename(temp,this.settingsPath)
    }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    this.rows=rows
  }
  require(id){
    const row=isId(id)&&this.rows.find(x=>x.id===id)
    if(!row)throw invalid()
    return row
  }
  async document(root,file){
    const data=await read(root,file,MAX_NOTE)
    let text
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(data).replace(/\r\n?/g,'\n')}
    catch{throw issue('ENCODING','临时打开仅支持 UTF-8 Markdown，原文件未修改。')}
    const row=this.rows.find(x=>same(x.file,file)&&same(x.root,root))??{id:randomUUID(),root,file}
    const next=[row,...this.rows.filter(x=>x.id!==row.id)].slice(0,MAX_RECENTS)
    if(this.rows[0]!==row)await this.save(next)
    return {...publicInfo(row),text}
  }
  open(file){
    return this.run(async()=>{
      if(!absolute(file)||!note(file))throw invalid()
      const entry=await fs.lstat(file)
      if(!entry.isFile())throw invalid()
      const canonical=await fs.realpath(file)
      if(!note(canonical)||path.basename(canonical)!==path.basename(file)&&process.platform!=='win32')throw invalid()
      return this.document(path.dirname(canonical),canonical)
    })
  }
  reopen(id){
    return this.run(()=>{
      const row=this.require(id)
      return this.document(row.root,row.file)
    })
  }
  recent(){
    return this.run(()=>Promise.all(this.rows.map(async row=>({
      ...publicInfo(row),available:await regular(row.root,row.file).then(stat=>stat.size<=MAX_NOTE,()=>false)
    }))))
  }
  clear(){return this.run(async()=>{await this.save([]);return true})}
  image(id,raw){
    return this.run(async()=>{
      const row=this.require(id),file=localPath(row,raw)
      const mime=images.get(path.extname(file).toLowerCase())
      if(!mime)throw invalid()
      const data=await read(row.root,file,MAX_IMAGE)
      return 'data:image/'+mime+';base64,'+data.toString('base64')
    })
  }
  follow(id,raw){
    return this.run(async()=>{
      const row=this.require(id)
      if(typeof raw!=='string'||raw.length>4096)throw invalid()
      const [ref,...rest]=raw.split('#'),file=localPath(row,ref)
      if(!note(file))throw invalid()
      let heading
      try{heading=decodeURIComponent(rest.join('#'))}catch{throw invalid()}
      return {...await this.document(row.root,file),heading}
    })
  }
  pathForIntake(id){
    return this.run(async()=>{
      const row=this.require(id)
      await regular(row.root,row.file)
      return row.file
    })
  }
}
function registerNoteReader(handle,{pickFile,settingsPath}){
  const reader=new NoteReader(settingsPath)
  handle('readerPick',async()=>{
    const file=await pickFile({title:'临时打开 Markdown',properties:['openFile'],filters:[{name:'Markdown',extensions:['md']}]})
    return file?reader.open(file):null
  })
  for(const [channel,method] of Object.entries({
    readerDrop:'open',readerRecent:'recent',readerReopen:'reopen',readerClear:'clear',readerImage:'image',readerFollow:'follow'
  }))handle(channel,(...args)=>reader[method](...args))
  return reader
}
module.exports={NoteReader,registerNoteReader}
