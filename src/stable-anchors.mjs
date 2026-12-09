const stableId=/^section-[a-f0-9]{6,32}$/
const tag=/^<a id="(section-[a-f0-9]{6,32})"><\/a>[ \t]*$/
export const isStableHeadingId=value=>typeof value==='string'&&stableId.test(value)
export const anchorTag=id=>'<a id="'+id+'"></a>'
export const anchorLine=value=>tag.exec(value)?.[1]
export function anchorInsertion(text,row,id){
  if(!row||!row.canPin)throw new Error('这个标题不支持固定锚点。')
  if(row.anchorConflict)throw new Error('这个标题的固定锚点重复，请先在原文中修正。')
  let from=0
  for(let n=0;n<row.line;n++){
    const next=text.indexOf('\n',from)
    if(next<0)throw new Error('标题已经变更，请重新选择。')
    from=next+1
  }
  if(row.anchor)return {id:row.anchor,from,insert:''}
  if(!isStableHeadingId(id))throw new Error('固定锚点无效。')
  const prefix=from>0&&text[from-2]!=='\n'?'\n':''
  return {id,from,insert:prefix+anchorTag(id)+'\n\n'}
}
