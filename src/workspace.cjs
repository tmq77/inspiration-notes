const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { TextDecoder } = require('node:util')
const { noReplace } = require('./no-replace.cjs')
const { validateAttachments,writeAttachments } = require('./attachments.cjs')
const MAX_NOTE = 8 * 1024 * 1024
const IMAGES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.gif': 'gif', '.webp': 'webp', '.bmp': 'bmp', '.avif': 'avif' }
function error(code, message) { return Object.assign(new Error(message), { code }) }
function key(p) { return process.platform === 'win32' ? p.toLowerCase() : p }
function invalid() { return error('INVALID', '路径或名称无效，或超出项目目录。') }
function validName(name) {
  if (typeof name !== 'string' || !name || name.length > 255 || /[<>:"/\\|?*\x00-\x1f]/.test(name)
    || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) throw invalid()
  return name
}
function parts(rel) {
  if (typeof rel !== 'string' || rel.length > 4096) throw invalid()
  return rel === '' ? [] : rel.split('/').map(validName)
}
function isNote(rel) { if (typeof rel !== 'string' || !/\.md$/i.test(rel)) throw invalid() }
function version(buffer) { return createHash('sha256').update(buffer).digest('hex') }
const conflict = () => error('CONFLICT', '这篇笔记已被外部修改或移除。已保留当前草稿。')
async function readSmall(file, max) {
  const handle=await fs.open(file,'r')
  try {
    const stat=await handle.stat()
    if(!stat.isFile() || stat.size>max) throw error('LIMIT','文件类型不符或超出大小限制。')
    const data=Buffer.alloc(stat.size+1)
    const {bytesRead}=await handle.read(data,0,data.length,0)
    if(bytesRead!==stat.size) throw conflict()
    return data.subarray(0,bytesRead)
  } finally { await handle.close() }
}
function decode(buf) {
  try { return new TextDecoder('utf-8',{fatal:true}).decode(buf) }
  catch { throw error('ENCODING','首版仅支持 UTF-8 Markdown。原文件未修改。') }
}
class Workspace {
  constructor(settings,{move=noReplace}={}) { this.settings = settings; this.roots = []; this.queue = Promise.resolve(); this.moveNoReplace=move }
  run(fn) {
    const next = this.queue.then(fn)
    this.queue = next.catch(() => {})
    return next
  }
  async load() {
    try {
      const raw=JSON.parse(await fs.readFile(this.settings,'utf8'))
      this.roots=Array.isArray(raw)?raw.filter(p=>p&&typeof p.id==='string'&&typeof p.root==='string'&&path.isAbsolute(p.root)):[]
    } catch(e) { if(e.code!=='ENOENT' && !(e instanceof SyntaxError)) throw e }
  }
  projects() { return this.roots.map(p=>({...p,name:path.basename(p.root)||p.root})) }
  add(root) {
    return this.run(async () => {
      const actual = await fs.realpath(root)
      if (!(await fs.stat(actual)).isDirectory()) throw invalid()
      const old=this.projects().find(p=>key(p.root)===key(actual))
      if(old) return old
      const p={id:randomUUID(),root:actual}
      await fs.mkdir(path.dirname(this.settings),{recursive:true})
      const tmp=this.settings+'.'+randomUUID()+'.tmp'
      try { await fs.writeFile(tmp, JSON.stringify([...this.roots,p]), {flag:'wx'}); await fs.rename(tmp,this.settings) }
      finally { await fs.rm(tmp,{force:true}).catch(()=>{}) }
      this.roots.push(p)
      return {...p,name:path.basename(actual)||actual}
    })
  }
  async resolve(id,rel,kind) {
    const p=this.roots.find(x=>x.id===id)
    if(!p) throw invalid()
    const original=p.root
    if(key(await fs.realpath(original))!==key(original)) throw invalid()
    let current=original, stat=await fs.lstat(original)
    if(!stat.isDirectory()||stat.isSymbolicLink()) throw invalid()
    for(const name of parts(rel)) {
      current=path.join(current,name); stat=await fs.lstat(current)
      if(stat.isSymbolicLink()||key(await fs.realpath(current))!==key(current)) throw invalid()
    }
    if(kind==='dir'?!stat.isDirectory():!stat.isFile()) throw invalid()
    return current
  }
  async list(id,rel='') {
    const root=await this.resolve(id,rel,'dir')
    const files=await fs.readdir(root,{withFileTypes:true})
    return files.filter(e=>!e.name.startsWith('.') && (e.isDirectory() || e.isFile()&&/\.md$/i.test(e.name)))
      .sort((a,b)=>Number(b.isDirectory())-Number(a.isDirectory()) || a.name.localeCompare(b.name,undefined,{numeric:true}))
      .map(e=>({name:e.name,type:e.isDirectory()?'dir':'file',rel:rel?rel+'/'+e.name:e.name}))
  }
  async notePaths(id){
    const root=await this.resolve(id,'','dir')
    const todo=[''],paths=[]
    const maxNotes=6000,maxEntries=40000
    let scanned=0,truncated=false
    scan: for(let i=0;i<todo.length;i++){
      const rel=todo[i]
      let dir
      try{
        const absolute=rel?await this.resolve(id,rel,'dir'):root
        dir=await fs.opendir(absolute)
      }catch(e){
        if(!rel||!['ENOENT','ENOTDIR','EACCES','EPERM','INVALID'].includes(e.code))throw e
        continue
      }
      for await(const entry of dir){
        if(++scanned>maxEntries){truncated=true;break scan}
        if(entry.isSymbolicLink()||entry.name.startsWith('.'))continue
        try{validName(entry.name)}catch{continue}
        const next=rel?rel+'/'+entry.name:entry.name
        if(next.length>4096)continue
        if(entry.isDirectory())todo.push(next)
        else if(entry.isFile()&&/\.md$/i.test(entry.name)){
          if(paths.length>=maxNotes){truncated=true;break scan}
          paths.push(next)
        }
      }
    }
    paths.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
    return {paths,truncated}
  }
  mkdir(id,parent,name) {
    return this.run(async()=>{
      name=validName(name)
      await fs.mkdir(path.join(await this.resolve(id,parent,'dir'),name))
      return parent?parent+'/'+name:name
    })
  }
  create(id,parent,name) {
    return this.run(async()=>{
      name=validName(name)
      if(!/\.md$/i.test(name))name=validName(name+'.md')
      await fs.writeFile(path.join(await this.resolve(id,parent,'dir'),name),'',{flag:'wx'})
      return parent?parent+'/'+name:name
    })
  }
  relocate(id,rel,kind,newParent,newName) {
    return this.run(async()=>{
      if(!parts(rel).length || !['dir','file'].includes(kind))throw invalid()
      parts(newParent)
      newName=validName(newName)
      if(newName.startsWith('.'))throw invalid()
      if(kind==='file'){
        isNote(rel)
        if(!/\.md$/i.test(newName))newName=validName(newName+'.md')
      }
      const next=newParent?newParent+'/'+newName:newName
      if(rel!==next && rel.toLowerCase()===next.toLowerCase())
        throw error('INVALID','暂不支持只更改大小写。请先改成另一个名称。')
      const src=await this.resolve(id,rel,kind)
      if(rel===next)return rel
      const parent=await this.resolve(id,newParent,'dir')
      if(kind==='dir' && (key(parent)===key(src)||key(parent).startsWith(key(src)+path.sep)))
        throw error('INVALID','不能把文件夹移到自己或子文件夹中。')
      await this.moveNoReplace(src,path.join(parent,newName))
      return next
    })
  }
  async read(id,rel) {
    isNote(rel)
    const file=await this.resolve(id,rel,'file')
    let canonical=rel
    if(process.platform==='win32'){
      const actual=await fs.realpath(file)
      if(key(actual)!==key(file))throw invalid()
      canonical=path.relative(this.roots.find(p=>p.id===id).root,actual).split(path.sep).join('/')
      parts(canonical);isNote(canonical)
    }
    const data=await readSmall(file,MAX_NOTE)
    return {rel:canonical,text:decode(data).replace(/\r\n?/g,'\n'),version:version(data)}
  }
  save(id,rel,base,text,staged=[]) {
    return this.run(async()=>{
      isNote(rel)
      if(typeof text!=='string'||Buffer.byteLength(text)>MAX_NOTE) throw error('LIMIT','笔记超出大小限制。')
      const file=await this.resolve(id,rel,'file').catch(e=>{if(e.code==='ENOENT')throw conflict();throw e})
      const old=await readSmall(file,MAX_NOTE)
      if(version(old)!==base) throw conflict()
      const attachments=validateAttachments(staged,text)
      const src=decode(old)
      if(src.replace(/\r\n?/g,'\n')===text&&!attachments.length) return {version:base}
      const eol=src.includes('\r\n')&&!/(^|[^\r])\n/.test(src)?'\r\n':'\n'
      const bom=old.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?'\ufeff':''
      const bytes=Buffer.from(bom+text.replace(/\n/g,eol),'utf8')
      if(bytes.length>MAX_NOTE) throw error('LIMIT','笔记超出大小限制。')
      const tmp=path.join(path.dirname(file),'.inspiration-'+randomUUID()+'.tmp')
      const rollback=[]
      try {
        await fs.writeFile(tmp,bytes,{flag:'wx',mode:(await fs.stat(file)).mode&0o777})
        const dir=rel.includes('/')?rel.slice(0,rel.lastIndexOf('/'))+'/assets':'assets'
        await writeAttachments(attachments,file,()=>this.resolve(id,dir,'dir'),rollback)
        if(await this.resolve(id,rel,'file')!==file || version(await readSmall(file,MAX_NOTE))!==base) throw conflict()
        await fs.rename(tmp,file)
      } catch(e) {
        for(const undo of rollback.reverse())await undo()
        if(e.code==='ENOENT')throw conflict()
        throw e
      }
      finally { await fs.rm(tmp,{force:true}).catch(()=>{}) }
      return {version:version(bytes)}
    })
  }
  async image(id,note,src) {
    isNote(note); parts(note)
    if(typeof src!=='string' || src.length>4096) throw invalid()
    let local
    try { local=decodeURIComponent(src) } catch { throw invalid() }
    if(/[:\\?#]/.test(local)||local.startsWith('/')) throw invalid()
    const rel=path.posix.normalize(path.posix.join(path.posix.dirname(note),local))
    parts(rel)
    const mime=IMAGES[path.extname(rel).toLowerCase()]
    if(!mime) throw invalid()
    const data=await readSmall(await this.resolve(id,rel,'file'),6*1024*1024)
    return 'data:image/'+mime+';base64,'+data.toString('base64')
  }
}
module.exports={Workspace}
