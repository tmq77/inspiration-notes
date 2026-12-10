const fs=require('node:fs')
const fsp=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {crc32}=require('node:zlib')
const {Readable,Transform}=require('node:stream')
const {pipeline}=require('node:stream/promises')
const {ZipFile}=require('yazl')
const {openPromise}=require('yauzl')
const {noReplace}=require('./no-replace.cjs')

const MiB=1024*1024
const limits=Object.freeze({projects:100,entries:50000,file:512*MiB,total:2048*MiB,archive:2080*MiB})
const issue=(code,message)=>Object.assign(new Error(message),{code})
const fail=message=>issue('INVALID',message)
const limited=message=>issue('LIMIT',message)
const changed=()=>issue('CONFLICT','迁移包或目标路径发生变化。请选择 ZIP 和目标位置后重新预览。')
const inside=(root,item)=>{const rel=path.relative(root,item);return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep))}
const eqPath=(a,b)=>path.relative(a,b)===''
const folded=name=>name.normalize('NFC').toUpperCase().toLowerCase()
const tempName=/^\.inspiration(?:-export)?-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/i
const appearanceTemp=/^\.appearance-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.tmp$/i
const transient=(root,file)=>tempName.test(path.basename(file))||
  (path.dirname(path.relative(root,file))==='.inspiration'&&appearanceTemp.test(path.basename(file)))
const present=file=>fsp.lstat(file).catch(err=>{if(err.code==='ENOENT')return null;throw err})
const identity=(a,b)=>Boolean(a&&b&&a.dev===b.dev&&a.ino===b.ino)
const sameFile=(a,b)=>identity(a,b)&&a.isFile()&&b.isFile()&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs

function portablePath(raw){
  const pieces=typeof raw==='string'?raw.split('/'):[]
  if(!pieces.length||raw.length>4096||pieces.length>160||pieces.some(name=>
    !name||name.length>255||Buffer.byteLength(name)>255||name.includes('\uFFFD')||
    /[<>:"\\|?*\x00-\x1f\x7f]/.test(name)||/[. ]$/.test(name)||
    /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(?:\.|$)/i.test(name)))
    throw fail('ZIP 路径不兼容 Windows 或 macOS：'+String(raw).slice(0,165))
  return pieces
}
function normalizeWebLink(value){
  const invalid=()=>fail('只允许打开不含登录信息的 HTTP 或 HTTPS 网页。')
  if(typeof value!=='string'||value.length>4096||!/^https?:\/\//i.test(value)||/[\x00-\x20\x7f\\]/.test(value)||/^https?:\/\/[^/?#]*@/i.test(value))throw invalid()
  let url
  try{url=new URL(value)}catch{throw invalid()}
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.username||url.password)throw invalid()
  return url.href
}
function unique(name,used){
  let n=1,choice=name
  while(used.has(folded(choice))){
    const suffix=' ('+(++n)+')'
    const base=Array.from(name)
    while(Buffer.byteLength(base.join('')+suffix)>255||base.join('').length+suffix.length>255)base.pop()
    choice=base.join('')+suffix
  }
  used.add(folded(choice))
  return choice
}
function counted(counter,bytes){
  if(++counter.entries>limits.entries)throw limited('一个迁移包最多包含 50,000 个文件和目录。')
  if(!Number.isSafeInteger(bytes)||bytes<0||bytes>limits.file)throw limited('有文件超过迁移包单文件限制（512 MiB）。')
  counter.bytes+=bytes
  if(counter.bytes>limits.total)throw limited('迁移包原始文件总大小不能超过 2 GiB。')
}
async function directory(file){
  if(typeof file!=='string'||!path.isAbsolute(file))throw fail('请选择有效的本地目录。')
  const actual=await fsp.realpath(file),st=await fsp.lstat(actual)
  if(!st.isDirectory()||st.isSymbolicLink())throw fail('请选择有效的本地目录。')
  return {actual,st}
}
async function checkDirectory({actual,st}){
  if(!identity(st,await present(actual))||!eqPath(await fsp.realpath(actual),actual))throw changed()
}
async function exportInventory(workspace,ids,file,privateRoot){
  if(!Array.isArray(ids)||!ids.length||ids.length>limits.projects||new Set(ids).size!==ids.length)
    throw fail('请选择 1 至 100 个不同的项目。')
  const available=new Map(workspace.projects().map(p=>[p.id,p]))
  const projects=[],skipped=[],entries=[],used=new Set(),count={entries:0,bytes:0}
  for(const id of ids){
    const p=available.get(id)
    if(!p)throw fail('至少有一个所选项目已不存在。')
    const root=await workspace.resolve(id,'','dir')
    if(privateRoot&&inside(privateRoot,root))throw fail('应用数据目录不能作为项目导出。')
    if(inside(root,file))throw fail('请把 ZIP 保存到所选项目目录之外，以免将 ZIP 打包进自身。')
    const name=unique(portablePath(path.basename(root)||p.name)[0],used)
    projects.push(name)
    const todo=[{name,file:root}]
    while(todo.length){
      const row=todo.pop()
      const info=await fsp.lstat(row.file)
      if(info.isSymbolicLink()||(!info.isFile()&&!info.isDirectory())||transient(root,row.file)||(privateRoot&&inside(privateRoot,row.file))){
        counted(count,0)
        skipped.push(row.name)
        continue
      }
      const real=await fsp.realpath(row.file)
      if(!eqPath(real,row.file)||!inside(root,real))throw changed()
      portablePath(row.name)
      const dir=info.isDirectory()
      counted(count,dir?0:info.size)
      entries.push({...row,info,dir})
      if(!dir)continue
      const children=[]
      const levelNames=new Set()
      for await(const child of await fsp.opendir(row.file)){
        const key=folded(child.name)
        if(levelNames.has(key))throw fail('项目内存在大小写或 Unicode 名称冲突：'+row.name+'/'+child.name)
        levelNames.add(key)
        if(entries.length+todo.length+children.length+skipped.length>=limits.entries)throw limited('一个迁移包最多包含 50,000 个文件和目录。')
        children.push({name:row.name+'/'+child.name,file:path.join(row.file,child.name)})
      }
      if(!identity(info,await present(row.file))||!eqPath(await fsp.realpath(row.file),row.file))throw changed()
      children.sort((a,b)=>a.name.localeCompare(b.name))
      for(let i=children.length-1;i>=0;i--)todo.push(children[i])
    }
  }
  return {projects,skipped,entries,bytes:count.bytes}
}
async function* readVerified(row){
  const handle=await fsp.open(row.file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0))
  try{
    const real=await fsp.realpath(row.file)
    if(!eqPath(real,row.file)||!sameFile(row.info,await handle.stat()))throw changed()
    let at=0
    while(at<row.info.size){
      const buffer=Buffer.allocUnsafe(Math.min(256*1024,row.info.size-at))
      const {bytesRead}=await handle.read(buffer,0,buffer.length,at)
      if(!bytesRead)throw changed()
      yield buffer.subarray(0,bytesRead)
      at+=bytesRead
    }
    if(!sameFile(row.info,await handle.stat())||!sameFile(row.info,await present(row.file)))throw changed()
  }finally{await handle.close()}
}
async function createWorkspaceZip({workspace,ids,file,privateRoot,onPhase=()=>{},onPublished=null}){
  onPhase('scan')
  if(typeof file!=='string'||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.zip')throw fail('请选择 .zip 文件。')
  const parent=await directory(path.dirname(file))
  file=path.join(parent.actual,path.basename(file))
  if(await present(file))throw issue('EXISTS','ZIP 已存在。为避免覆盖，请选择新的文件名。')
  privateRoot=privateRoot?await fsp.realpath(privateRoot):null
  if(privateRoot&&inside(privateRoot,file))throw fail('请选择应用数据目录之外的位置保存 ZIP。')
  const inventory=await workspace.run(()=>exportInventory(workspace,ids,file,privateRoot))
  await checkDirectory(parent)
  onPhase('compress')
  const tmp=path.join(parent.actual,'.inspiration-export-'+randomUUID()+'.tmp')
  const zip=new ZipFile()
  let active,stop=false
  zip.on('error',err=>zip.outputStream.destroy(err))
  let emitted=0
  const bound=new Transform({transform(chunk,_encoding,cb){
    emitted+=chunk.length
    cb(emitted>limits.archive?limited('ZIP 文件超出 2,080 MiB 限制。'):null,chunk)
  }})
  const pipe=pipeline(zip.outputStream,bound,fs.createWriteStream(tmp,{flags:'wx',mode:0o600}))
  pipe.catch(()=>{stop=true;active?.destroy()})
  try{
    for(const row of inventory.entries){
      if(row.dir)zip.addEmptyDirectory(row.name+'/',{mtime:row.info.mtime})
      else zip.addReadStreamLazy(row.name,{size:row.info.size,mtime:row.info.mtime},callback=>{
        if(stop)return callback(changed())
        active=Readable.from(readVerified(row))
        active.once('error',err=>zip.outputStream.destroy(err))
        callback(null,active)
      })
    }
    zip.end()
    await pipe
    await checkDirectory(parent)
    onPhase('publish')
    const written=onPublished?await fsp.lstat(tmp):null
    // Publishing is a single operation that cannot replace any file, even if it was just created by Explorer.
    try{await noReplace(tmp,file)}catch(e){if(e.code==='EEXIST')throw issue('EXISTS','ZIP 已存在。请换个文件名。');throw e}
    if(onPublished){
      // The reveal capability is optional. A completed export stays successful
      // even if the user moved the archive before we could remember it.
      const archived=await present(file).catch(()=>null)
      if(archived?.isFile()&&identity(written,archived))onPublished(file,archived)
    }
    const {projects,skipped,bytes}=inventory
    return {name:path.basename(file),projects,skipped,bytes}
  }catch(err){zip.outputStream.destroy(err);await pipe.catch(()=>{});throw err}
  finally{await fsp.rm(tmp,{force:true}).catch(()=>{})}
}
function zipEntry(entry){
  const metadataDir=(entry.externalFileAttributes&0x10)!==0
  const unixType=(entry.externalFileAttributes>>>16)&0o170000
  const dir=entry.fileName.endsWith('/')
  if((unixType&&unixType!==(dir?0o40000:0o100000))||(metadataDir&&!dir))
    throw fail('ZIP 包含链接或非普通文件：'+entry.fileName.slice(0,165))
  if(entry.isEncrypted()||![0,8].includes(entry.compressionMethod))throw fail('不支持加密 ZIP 或非标准压缩方式。')
  if(dir&&(entry.uncompressedSize!==0||entry.crc32!==0))throw fail('ZIP 中的文件夹条目不合法。')
  const pieces=portablePath(dir?entry.fileName.slice(0,-1):entry.fileName)
  if(pieces.length===1&&!dir)throw fail('ZIP 根目录只能包含项目文件夹。')
  return {entry,pieces,dir}
}
async function archiveRead(file,fn){
  if(typeof file!=='string'||!path.isAbsolute(file))throw fail('请选择有效的本地 ZIP。')
  const real=await fsp.realpath(file)
  const before=await fsp.lstat(real)
  if(!before.isFile())throw fail('请选择有效的本地 ZIP。')
  if(before.size>limits.archive)throw limited('ZIP 文件超出 2,080 MiB 限制。')
  let zip
  try{
    zip=await openPromise(real,{autoClose:false,strictFileNames:true,validateEntrySizes:true})
    if(zip.entryCount>limits.entries)throw limited('ZIP 文件和目录数量超出 50,000 项限制。')
    const rootNodes=new Map(),rows=[],dirs=[],count={entries:0,bytes:0},hash=createHash('sha256')
    hash.update(JSON.stringify([before.dev,before.ino,before.size,before.mtimeMs,before.ctimeMs]))
    for await(const entry of zip.eachEntry()){
      const row=zipEntry(entry), {pieces,dir}=row
      counted(count,entry.uncompressedSize)
      let level=rootNodes
      for(let i=0;i<pieces.length;i++){
        const name=pieces[i],key=folded(name),last=i===pieces.length-1,shouldDir=!last||dir
        let node=level.get(key)
        if(!node){
          if(dirs.length+rows.length>=limits.entries)throw limited('ZIP 中文件和目录数量超出 50,000 项限制。')
          node={children:new Map(),name,dir:shouldDir,explicit:last}
          level.set(key,node)
          if(shouldDir)dirs.push(pieces.slice(0,i+1))
          if(i===0&&level.size>limits.projects)throw limited('一个迁移包最多包含 100 个项目。')
        }else{
          if(node.name!==name||!node.dir||!shouldDir||(last&&node.explicit))
            throw fail('ZIP 存在重复或冲突名称：'+entry.fileName.slice(0,165))
          node.explicit||=last
        }
        level=node.children
      }
      if(!dir)rows.push(row)
      hash.update(JSON.stringify([entry.fileName,entry.compressedSize,entry.uncompressedSize,entry.crc32,entry.relativeOffsetOfLocalHeader,entry.externalFileAttributes]))
    }
    if(!rootNodes.size)throw fail('ZIP 中没有项目文件夹。')
    if(!sameFile(before,await present(real)))throw changed()
    return await fn({zip,dirs,rows,bytes:count.bytes,sources:[...rootNodes.values()].map(n=>n.name),fingerprint:hash.digest('hex'),verify:async()=>{if(!sameFile(before,await present(real)))throw changed()}})
  }catch(err){
    if(err.code)throw err
    throw fail('ZIP 无法读取、名称不安全或数据已损坏。')
  }finally{zip?.close()}
}
async function namesFor(parent,sources,workspace){
  const used=new Set((await fsp.readdir(parent)).map(folded))
  for(const p of workspace?.projects()??[])if(eqPath(path.dirname(p.root),parent))used.add(folded(path.basename(p.root)))
  // Never let an earlier colliding root take a later root's exact free name.
  const exact=new Set(sources.filter(name=>!used.has(folded(name))).map(folded))
  for(const key of exact)used.add(key)
  return sources.map(source=>({source,destination:exact.has(folded(source))?source:unique(source,used)}))
}
function previewData(inventory,parent,projects){
  return {fingerprint:inventory.fingerprint,bytes:inventory.bytes,projects,
    destination:parent.actual,parentToken:[parent.st.dev,parent.st.ino]}
}
async function previewWorkspaceZip({workspace,file,parent,onPhase=()=>{}}){
  onPhase('validate')
  const resolved=await directory(parent)
  return archiveRead(file,async inventory=>previewData(inventory,resolved,await namesFor(resolved.actual,inventory.sources,workspace)))
}
function integrity(entry){
  let size=0,checksum=0
  return new Transform({
    transform(chunk,_encoding,cb){
      size+=chunk.length
      if(size>entry.uncompressedSize)return cb(fail('ZIP 文件解压后超出声明大小。'))
      checksum=crc32(chunk,checksum)
      cb(null,chunk)
    },
    flush(cb){cb(size===entry.uncompressedSize&&checksum===entry.crc32?null:fail('ZIP 校验失败：'+entry.fileName.slice(0,165)))}
  })
}
async function importWorkspaceZip({workspace,file,parent,expected,onPhase=()=>{}}){
  onPhase('validate')
  const target=await directory(parent)
  return archiveRead(file,async inventory=>{
    const plan=previewData(inventory,target,await namesFor(target.actual,inventory.sources,workspace))
    if(JSON.stringify(plan)!==JSON.stringify(expected))throw changed()
    await checkDirectory(target)
    onPhase('extract')
    const temporary=await fsp.mkdtemp(path.join(target.actual,'.inspiration-import-'))
    const stage=await directory(temporary), committed=[]
    try{
      for(const pieces of inventory.dirs)await fsp.mkdir(path.join(temporary,...pieces),{mode:0o700})
      for(const {entry,pieces} of inventory.rows){
        await checkDirectory(stage)
        const dest=path.join(temporary,...pieces)
        if(!eqPath(await fsp.realpath(path.dirname(dest)),path.dirname(dest)))throw changed()
        await pipeline(await inventory.zip.openReadStreamPromise(entry),integrity(entry),fs.createWriteStream(dest,{flags:'wx',mode:0o600}))
        const mtime=entry.getLastModDate()
        if(Number.isFinite(mtime.getTime()))await fsp.utimes(dest,mtime,mtime)
      }
      await inventory.verify()
      onPhase('register')
      for(const {source,destination} of plan.projects){
        await checkDirectory(target)
        await checkDirectory(stage)
        const from=path.join(temporary,source),to=path.join(target.actual,destination)
        const st=await fsp.lstat(from)
        if(st.isSymbolicLink()||!st.isDirectory()||!eqPath(await fsp.realpath(from),from))throw changed()
        try{await noReplace(from,to)}catch(e){if(e.code==='EEXIST')throw changed();throw e}
        committed.push({from,to,st})
      }
      await checkDirectory(target)
      const projects=await workspace.addMany(committed.map(row=>row.to),{requireNew:true})
      return {projects}
    }catch(err){
      const leftover=[]
      for(const row of committed.reverse()){
        try{
          await checkDirectory(target)
          await checkDirectory(stage)
          if(identity(row.st,await present(row.to)))await noReplace(row.to,row.from)
        }catch{leftover.push(path.basename(row.to))}
      }
      if(leftover.length)throw issue('CONFLICT','导入未登记。以下新目录无法安全回滚，请手动检查：'+leftover.join('、'))
      throw err
    }finally{
      if(identity(stage.st,await present(temporary)))await fsp.rm(temporary,{recursive:true,force:true}).catch(()=>{})
    }
  })
}
module.exports={createWorkspaceZip,previewWorkspaceZip,importWorkspaceZip,portablePath,normalizeWebLink,limits}
