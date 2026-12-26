const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {noReplace}=require('./no-replace.cjs')
const {validateFonts,embedFonts}=require('./export-fonts.cjs')
const EXPORT_MAX=64*1024*1024
const PNG=/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i
const signature=Buffer.from([137,80,78,71,13,10,26,10])
const invalid=message=>Object.assign(new Error(message),{code:'INVALID'})
function nameFor(title,ext){
  if(typeof title!=='string'||title.length>255)throw invalid('无效的笔记名称。')
  const name=title.replace(/\.md$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').trim().replace(/[. ]+$/,'').slice(0,120)
  return (name||'灵感笔记')+'.'+ext
}
const lstat=file=>fs.lstat(file).catch(e=>{if(e.code==='ENOENT')return null;throw e})
const same=(a,b)=>Boolean(a?.isFile()&&b?.isFile()&&a.ino===b.ino&&a.dev===b.dev&&a.size===b.size&&a.mtimeMs===b.mtimeMs)
function registerExportActions(handle,{choose,printPdf,writeImage}){
  let working=false
  handle('exportDocument',async(format,title,html,fonts)=>{
    if(!['html','pdf'].includes(format)||typeof html!=='string'||!html.startsWith('<!doctype html>'))
      throw invalid('无效的导出请求。')
    if(Buffer.byteLength(html)>EXPORT_MAX)throw Object.assign(new Error('完整导出超出 64 MiB 限制，未写入文件。'),{code:'LIMIT'})
    if(working)throw invalid('上一项导出仍在处理。')
    validateFonts(fonts)
    working=true
    try{
      const selected=await choose({title:'导出为 '+format.toUpperCase(),defaultPath:nameFor(title,format),
        filters:[{name:format==='pdf'?'PDF 文档':'独立 HTML 网页',extensions:[format]}],
        properties:['showOverwriteConfirmation']})
      if(!selected)return null
      if(typeof selected!=='string'||!path.isAbsolute(selected))throw invalid('无效的导出位置。')
      const ext=path.extname(selected)
      if(ext&&ext.toLowerCase()!=='.'+format)throw invalid('请保存为 .'+format+'，避免覆盖其他类型的文件。')
      const file=ext?selected:selected+'.'+format
      const before=await lstat(file)
      if(before&&(!before.isFile()||!ext))throw invalid('目标不是可覆盖的同类型文件，请另选名称。')
      const document=await embedFonts(html,fonts)
      if(fonts&&Buffer.byteLength(document)>EXPORT_MAX)throw Object.assign(new Error('嵌入字体后超过 64 MiB，请改用通用排版或分章导出。'),{code:'LIMIT'})
      const data=format==='pdf'?await printPdf(document):document
      if(format==='pdf'&&(!Buffer.isBuffer(data)||data.subarray(0,5).toString()!=='%PDF-'))throw invalid('无法生成有效的 PDF。')
      const tmp=path.join(path.dirname(file),'.inspiration-export-'+randomUUID()+'.tmp')
      try{
        await fs.writeFile(tmp,data,{flag:'wx',mode:0o600})
        if(before){
          if(!same(before,await lstat(file)))throw Object.assign(new Error('文件在导出期间被修改，已取消覆盖。'),{code:'CONFLICT'})
          await fs.rename(tmp,file)
        }else await noReplace(tmp,file)
      }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
      return {name:path.basename(file)}
    }finally{working=false}
  })
  handle('copyPlotImage',async data=>{
    if(typeof data!=='string'||data.length>12*1024*1024||!PNG.test(data))throw invalid('只允许复制有效的 PNG。')
    if(!Buffer.from(data.slice(data.indexOf(',')+1,data.indexOf(',')+13),'base64').subarray(0,8).equals(signature))throw invalid('客户端没有生成有效的 PNG。')
    await writeImage(data)
    return true
  })
}
module.exports={registerExportActions}
