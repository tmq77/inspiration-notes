const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {TextDecoder}=require('node:util')
const DIR='.inspiration', FILE=DIR+'/project.json', LIMIT=128*1024
const code=(code,message)=>Object.assign(new Error(message),{code})
const invalid=()=>code('INVALID','项目外观配置无效，原文件未修改。')
const conflict=()=>code('CONFLICT','项目外观已在别处更改，请重新打开项目后再操作。')
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const hex=value=>typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)
const glyphs=new Set(['','spark','folder','book','code','star','tag'])
function isPin(value){
  return typeof value==='string'&&value.length<=2048&&/\.md$/i.test(value)&&value.split('/').every(s=>
    s.length>0&&s.length<=255&&!s.startsWith('.')&&!/[<>:"\\|?*\x00-\x1f]/.test(s)&&!/[. ]$/.test(s)&&
    !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s))
}
function parseConfig(config){
  if(!config||typeof config!=='object'||Array.isArray(config))throw invalid()
  const {name,color,glyph,pins,colors,paper,translucency,grain}=config
  if(typeof name!=='string'||name.length>100||/[\x00-\x1f\x7f]/.test(name)||!(color===''||hex(color))||!glyphs.has(glyph)||
    !Array.isArray(pins)||pins.length>32||!pins.every(isPin)||new Set(pins).size!==pins.length||
    !Array.isArray(colors)||colors.length>3||!colors.every(hex)||!['','light','dark','system'].includes(paper)||
    !Number.isInteger(translucency)||translucency<0||translucency>100||typeof grain!=='boolean')throw invalid()
  return {name:name.trim(),color:color.toUpperCase(),glyph,pins:[...pins],colors:colors.map(x=>x.toUpperCase()),paper,translucency,grain}
}
function decodeProjectAppearance(bytes){
  if(bytes.length>LIMIT)throw invalid()
  let value
  try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw invalid()}
  if(value?.schema!==1)throw invalid()
  return parseConfig(value)
}
function registerProjectAppearance(handle,{workspace}){
  const resolve=(id,item,kind)=>workspace.resolve(id,item,kind,{templates:true})
  async function read(id){
    await resolve(id,'','dir')
    let file
    try{file=await resolve(id,FILE,'file')}catch(e){
      if(e.code==='ENOENT')return {config:null,version:null}
      throw e
    }
    const opened=await fs.open(file,'r')
    try{
      const stat=await opened.stat()
      if(!stat.isFile()||stat.size>LIMIT)throw invalid()
      const data=Buffer.alloc(stat.size+1)
      const {bytesRead}=await opened.read(data,0,data.length,0)
      if(bytesRead!==stat.size)throw conflict()
      const bytes=data.subarray(0,bytesRead)
      return {config:decodeProjectAppearance(bytes),version:digest(bytes)}
    }finally{await opened.close()}
  }
  handle('projectAppearanceRead',read)
  handle('projectAppearanceWrite',(id,expected,config)=>workspace.run(async()=>{
    if(expected!==null&&!(typeof expected==='string'&&/^[\da-f]{64}$/.test(expected)))throw invalid()
    config=parseConfig(config)
    const check=async()=>{if((await read(id)).version!==expected)throw conflict()}
    await check()
    const root=await resolve(id,'','dir')
    if(expected===null)await fs.mkdir(path.join(root,DIR)).catch(e=>{if(e.code!=='EEXIST')throw e})
    const parent=await resolve(id,DIR,'dir')
    const value=JSON.stringify({schema:1,...config},null,2)+'\n'
    if(expected===null){
      try{await workspace.writeNew(parent,'project.json',value)}catch(e){if(e.code==='EEXIST')throw conflict();throw e}
    }else{
      const temp=path.join(parent,'.appearance-'+randomUUID()+'.tmp')
      const file=await resolve(id,FILE,'file')
      try{
        await fs.writeFile(temp,value,{flag:'wx',mode:(await fs.stat(file)).mode&0o777})
        await check()
        await fs.rename(temp,file)
      }finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    }
    return {config,version:digest(value)}
  }))
}
module.exports={registerProjectAppearance,decodeProjectAppearance}
