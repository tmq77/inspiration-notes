const short=(value,size=74)=>{
  const chars=[...String(value).slice(0,(size+1)*2)]
  return chars.length>size?chars.slice(0,size).join('')+'…':chars.join('')
}
export function sidebarNotePreview(markdown){
  const lines=[]
  if(typeof markdown!=='string')return {title:'',lines}
  const rows=markdown.slice(0,5000).replace(/^\uFEFF/,'').split(/\r?\n/)
  if(/^---\s*$/.test(rows[0])){
    const end=rows.findIndex((line,i)=>i>0&&/^---\s*$/.test(line))
    if(end<0)return {title:'',lines}
    rows.splice(0,end+1)
  }
  let title='',fence=''
  for(let line of rows){
    line=line.trim()
    const boundary=/^(`{3,}|~{3,})(.*)$/.exec(line)
    if(boundary){
      if(!fence)fence=boundary[1]
      else if(boundary[1][0]===fence[0]&&boundary[1].length>=fence.length&&!boundary[2].trim())fence=''
      continue
    }
    if(fence||!line||/^<|^\[TOC\]$|^\[.+?\]:\s+/i.test(line))continue
    const heading=/^#{1,6}\s+(.+)$/.exec(line)
    if(heading&&!title&&!lines.length){title=short(heading[1].replace(/\s+#+$/,''),58);continue}
    line=line.replace(/^#{1,6}\s+|^>\s*|^(?:[-+*]|\d+\.)\s+/,'')
      .replace(/!\[[^\]]*\]\([^)]*\)/g,'')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
      .trim()
    if(line)lines.push(short(line))
    if(lines.length===3)break
  }
  return {title,lines}
}
export function sidebarFolderPreview(entries){
  const rows=Array.isArray(entries)?entries.filter(e=>e&&['dir','note','file'].includes(e.type)&&typeof e.name==='string'):[]
  const lines=rows.slice(0,4).map(e=>(e.type==='dir'?'▸ ':'')+short(e.name))
  if(rows.length>4)lines.push('另有 '+(rows.length-4)+' 项')
  return {title:'',lines}
}
export function sidebarPreviewPosition(rect,windowWidth,windowHeight){
  const width=Math.max(0,Math.min(294,windowWidth-20))
  return {left:Math.max(10,Math.min(rect.right+10,windowWidth-width-10)),
    top:Math.max(10,Math.min(rect.top,windowHeight-194)),width}
}
