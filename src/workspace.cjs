const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { TextDecoder } = require('node:util')
const { noReplace } = require('./no-replace.cjs')
const { moveNoteWithBookmarks } = require('./portable-bookmarks.cjs')
const { moveWithNoteSnapshots } = require('./note-snapshots.cjs')
const { moveFolderWithCollections } = require('./note-collections.cjs')
const { validateAttachments,writeAttachments } = require('./attachments.cjs')
const { directoryIdentity } = require('./project-relink.cjs')
const MAX_NOTE = 8 * 1024 * 1024
const MAX_TEMPLATE = 256 * 1024
const TEMPLATE_DIR = '.inspiration/templates'
const reserved = name => name?.toLowerCase()==='.inspiration'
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
function markdownName(value) {
  const name=validName(value)
  if(name.startsWith('.'))throw invalid()
  return /\.md$/i.test(name)?name:validName(name+'.md')
}
function content(value,max){
  if(typeof value!=='string'||Buffer.byteLength(value)>max)throw error('LIMIT','内容超出大小限制。')
  return value
}
function isNote(rel) { if (typeof rel !== 'string' || !/\.md$/i.test(rel)) throw invalid() }
function version(buffer) { return createHash('sha256').update(buffer).digest('hex') }
const conflict = () => error('CONFLICT', '这篇笔记已被外部修改或移除。已保留当前草稿。')
const normalizeLines=text=>text.replace(/\r\n?/g,'\n')
// Keep an untouched tagged front matter block byte-identical even when the
// normal editor input uses LF and the original header used mixed endings.
function preserveTagHeader(src,text,eol){
  const header=/^---[ \t]*\n[\s\S]*?^(?:---|\.\.\.)[ \t]*(?:\n|$)/m.exec(text.slice(0,32768))
  if(header?.index!==0||!/^(?:tags|"tags"|'tags')[ \t]*:(?:[ \t]|$)/m.test(header[0])||
    !normalizeLines(src.slice(0,65536)).startsWith(header[0]))return text.replace(/\n/g,eol)
  let at=0
  for(let i=0;i<header[0].length;i++,at++)if(src[at]==='\r'&&src[at+1]==='\n')at++
  return src.slice(0,at)+text.slice(header[0].length).replace(/\n/g,eol)
}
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
  projects() { return this.roots.map(({rootIdentity,...p})=>({...p,name:path.basename(p.root)||p.root})) }
  async persistRoots(after,recheck=async()=>{}) {
    await fs.mkdir(path.dirname(this.settings),{recursive:true})
    const tmp=this.settings+'.'+randomUUID()+'.tmp'
    try {
      await fs.writeFile(tmp,JSON.stringify(after),{flag:'wx'})
      await recheck()
      await fs.rename(tmp,this.settings)
    }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
    this.roots=after
  }
  async add(root) { return (await this.addMany([root]))[0] }
  addMany(roots,{requireNew=false}={}) {
    return this.run(async () => {
      const after=this.roots.slice(), selected=[]
      for(const root of roots){
        const actual=await fs.realpath(root)
        const stat=await fs.lstat(actual,{bigint:true})
        if (!stat.isDirectory()||stat.isSymbolicLink()) throw invalid()
        let p=after.find(p=>key(p.root)===key(actual))
        if(requireNew&&(p||key(actual)!==key(root)))throw error('CONFLICT','项目位置发生变化，未登记新的项目。')
        if(!p){p={id:randomUUID(),root:actual,rootIdentity:directoryIdentity(stat)};after.push(p)}
        const {rootIdentity,...project}=p
        selected.push({...project,name:path.basename(actual)||actual})
      }
      if(after.length===this.roots.length)return selected
      await this.persistRoots(after)
      return selected
    })
  }
  async resolve(id,rel,kind,{templates=false}={}) {
    const p=this.roots.find(x=>x.id===id)
    if(!p) throw invalid()
    const original=p.root
    if(key(await fs.realpath(original))!==key(original)) throw invalid()
    let current=original, stat=await fs.lstat(original)
    if(!stat.isDirectory()||stat.isSymbolicLink()) throw invalid()
    const segments=parts(rel)
    if(!templates&&reserved(segments[0]))throw invalid()
    for(const name of segments) {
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
      if(!parent&&reserved(name))throw invalid()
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
  async templateFolder(id,create=false){
    // Resolve each directory before creating a child; never recursively follow a link.
    let parent=await this.resolve(id,'','dir')
    for(const rel of ['.inspiration',TEMPLATE_DIR]){
      if(create)await fs.mkdir(path.join(parent,rel.split('/').at(-1))).catch(e=>{if(e.code!=='EEXIST')throw e})
      parent=await this.resolve(id,rel,'dir',{templates:true})
    }
    return parent
  }
  async templateList(id){
    let dir
    try{dir=await this.templateFolder(id)}catch(e){if(e.code==='ENOENT'){await this.resolve(id,'','dir');return []}throw e}
    const names=[]
    for await(const entry of await fs.opendir(dir)){
      if(!entry.isFile()||!/\.md$/i.test(entry.name))continue
      try{markdownName(entry.name)}catch{continue}
      names.push(entry.name)
      if(names.length>1000)throw error('LIMIT','模板数量超出限制（1000 个）。')
    }
    return names.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
  }
  async templateRead(id,name){
    isNote(name);markdownName(name)
    const file=await this.resolve(id,TEMPLATE_DIR+'/'+name,'file',{templates:true})
    const data=await readSmall(file,MAX_TEMPLATE)
    return {name,text:decode(data).replace(/\r\n?/g,'\n'),version:version(data)}
  }
  async writeNew(parent,name,value){
    const temp=path.join(parent,'.inspiration-'+randomUUID()+'.tmp')
    try{
      await fs.writeFile(temp,value,{flag:'wx'})
      await this.moveNoReplace(temp,path.join(parent,name))
    }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
  }
  noteFromTemplate(id,parent,title,text){
    return this.run(async()=>{
      const name=markdownName(title)
      await this.writeNew(await this.resolve(id,parent,'dir'),name,content(text,MAX_NOTE))
      return parent?parent+'/'+name:name
    })
  }
  templateSave(id,oldName,base,title,text){
    return this.run(async()=>{
      const name=markdownName(title),value=content(text,MAX_TEMPLATE)
      const result={name,text:value,version:version(Buffer.from(value))}
      if(oldName===null){
        if(base!==null)throw invalid()
        await this.writeNew(await this.templateFolder(id,true),name,value)
        return result
      }
      isNote(oldName);markdownName(oldName)
      if(oldName!==name&&oldName.toLowerCase()===name.toLowerCase())
        throw error('INVALID','暂不支持只改名称大小写，请先使用其他名称。')
      const parent=await this.templateFolder(id)
      const check=async()=>{
        const original=await this.templateRead(id,oldName).catch(e=>{if(e.code==='ENOENT')throw conflict();throw e})
        if(original.version!==base)throw error('CONFLICT','模板已被外部修改，未覆盖磁盘内容。')
      }
      await check()
      if(oldName!==name){
        await this.writeNew(parent,name,value)
        try{await check();await fs.unlink(path.join(parent,oldName))}
        catch(e){
          const copy=await this.templateRead(id,name).catch(()=>null)
          if(copy?.version===result.version)await fs.unlink(path.join(parent,name)).catch(()=>{})
          throw e
        }
        return result
      }
      const temp=path.join(parent,'.inspiration-'+randomUUID()+'.tmp')
      try{
        const file=path.join(parent,name)
        const stat=await fs.stat(file)
        await fs.writeFile(temp,value,{flag:'wx',mode:stat.mode&0o777})
        await check()
        await fs.rename(temp,file)
      }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
      return result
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
      if(kind==='file')await moveWithNoteSnapshots(this,id,rel,next,()=>moveNoteWithBookmarks(this,id,rel,next,src,path.join(parent,newName)))
      else await moveFolderWithCollections(this,id,rel,next,src,path.join(parent,newName))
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
      const bytes=Buffer.from(bom+preserveTagHeader(src,text,eol),'utf8')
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
  async resolveImage(id,note,src) {
    isNote(note); parts(note)
    if(typeof src!=='string' || src.length>4096) throw invalid()
    let local
    try { local=decodeURIComponent(src) } catch { throw invalid() }
    if(/[:\\?#]/.test(local)||local.startsWith('/')) throw invalid()
    const rel=path.posix.normalize(path.posix.join(path.posix.dirname(note),local))
    parts(rel)
    const mime=IMAGES[path.extname(rel).toLowerCase()]
    if(!mime) throw invalid()
    return {rel,mime,file:await this.resolve(id,rel,'file')}
  }
  async image(id,note,src) {
    const {mime,file}=await this.resolveImage(id,note,src)
    const data=await readSmall(file,6*1024*1024)
    return 'data:image/'+mime+';base64,'+data.toString('base64')
  }
  async imagePreview(id,note,src,known=null) {
    const {rel,mime,file}=await this.resolveImage(id,note,src)
    const stamp=stat=>{
      if(!stat.isFile()||stat.size>6n*1024n*1024n)throw error('LIMIT','文件类型不符或超出大小限制。')
      return version(Buffer.from([stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':')))
    }
    const options={bigint:true}
    const before=stamp(await fs.stat(file,options))
    if(known===before)return {version:before}
    const handle=await fs.open(file,'r')
    try{
      const opened=await handle.stat(options)
      if(stamp(opened)!==before)throw conflict()
      const data=Buffer.alloc(Number(opened.size)+1)
      const {bytesRead}=await handle.read(data,0,data.length,0)
      if(bytesRead!==Number(opened.size)||stamp(await handle.stat(options))!==before||
        await this.resolve(id,rel,'file')!==file||stamp(await fs.stat(file,options))!==before)throw conflict()
      return {version:before,data:'data:image/'+mime+';base64,'+data.subarray(0,bytesRead).toString('base64')}
    }finally{await handle.close()}
  }
}
module.exports={Workspace}
