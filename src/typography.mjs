export const typographyFaces=Object.freeze([
  Object.freeze({id:'system',name:'系统默认'}),
  Object.freeze({id:'yuan',name:'975 圆体 SC'}),
  Object.freeze({id:'song',name:'思源宋体 SC'})
])
export const defaultTypography=Object.freeze({font:'system',size:15,lineHeight:1.83})
export const typographyLimits=Object.freeze({minSize:13,maxSize:26,minLeading:1.55,maxLeading:2.20})
function valid(v,min,max){return typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max}
export function normalizeTypography(value){
  const {minSize,maxSize,minLeading,maxLeading}=typographyLimits
  return {
    font:typographyFaces.some(f=>f.id===value?.font)?value.font:defaultTypography.font,
    size:valid(value?.size,minSize,maxSize)?Math.round(value.size):defaultTypography.size,
    lineHeight:valid(value?.lineHeight,minLeading,maxLeading)?Math.round(value.lineHeight*100)/100:defaultTypography.lineHeight
  }
}
export function sameTypography(a,b){return a.font===b.font&&a.size===b.size&&a.lineHeight===b.lineHeight}
export function renderTypography(value,root){
  const type=normalizeTypography(value)
  root.dataset.noteFont=type.font
  root.style.setProperty('--note-size',type.size+'px')
  root.style.setProperty('--note-leading',String(type.lineHeight))
}
