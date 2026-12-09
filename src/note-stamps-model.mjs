/* Fixed artwork: only the color parameter comes from the chooser. */
const today='<rect x="37" y="37" width="24" height="23" rx="4"/><path d="M37 44h24M43 34v6m12-6v6"/><circle cx="49" cy="51.5" r="2.2" fill="currentColor" stroke="none"/>'
const complete='<circle cx="49" cy="49" r="13"/><path d="m42.5 49 4.2 4.2 8.7-9"/>'
const organize='<path d="M37 44h11l3 3h10v13H37zm2-1v-5h9l3 3h8v5m-16 6h12m-12 4h8"/>'
const idea='<path d="M43 58v-4a12 12 0 1 1 12 0v4zM45 62h8m-6 4h4m-2-31v-4m-12 8-3-3m27 3 3-3"/>'
const important='<path d="m49 34 3.9 10.6 11.1.6-8.7 7 2.8 11-9.1-6.1-9.1 6.1 2.8-11-8.7-7 11.1-.6z"/>'
const remember='<path d="M41 35h16a2 2 0 0 1 2 2v27L49 57l-10 7V37a2 2 0 0 1 2-2zm3 9h10m-10 5h7"/>'

const frames=[
  '<rect x="9" y="12" width="222" height="80" rx="15"/><rect x="15" y="18" width="210" height="68" rx="10" opacity=".36"/>',
  '<rect x="11" y="15" width="218" height="74" rx="37"/><path d="M29 29c-15 12-15 34 0 46m182-46c15 12 15 34 0 46" opacity=".38"/>',
  '<path d="M18 16h204l9 9v54l-9 9H18l-9-9V25z"/><path d="M21 22h198l6 6v48l-6 6H21l-6-6V28z" stroke-dasharray="3 5" opacity=".44"/>',
  '<path d="M9 52c0-22 27-40 59-40h104c32 0 59 18 59 40s-27 40-59 40H68C36 92 9 74 9 52z"/><path d="M25 52h7m-3.5-3.5v7m180-3.5h7m-3.5-3.5v7" opacity=".5"/>',
  '<rect x="10" y="16" width="220" height="72" rx="7"/><path d="M15 37V22h14m182 0h14v15m0 30v15h-14M29 82H15V67" opacity=".49"/>',
  '<path d="M11 24a8 8 0 0 0 8-8h202a8 8 0 0 0 8 8v56a8 8 0 0 0-8 8H19a8 8 0 0 0-8-8z"/><path d="M75 22v60" opacity=".54" stroke-dasharray="2 5"/>'
]

export const stampDesigns=Object.freeze([
  ['today','今日','TODAY',today],
  ['done','完成','DONE',complete],
  ['sort','待整理','TO SORT',organize],
  ['idea','灵感','IDEA',idea],
  ['focus','重点','KEY POINT',important],
  ['keep','值得记','KEEP',remember]
].map(([id,label,caption,symbol],i)=>Object.freeze({id,label,caption,symbol,frame:frames[i]})))

export function normalizeStampColor(input){
  if(typeof input!=='string')return null
  const color=input.trim()
  return /^#[a-f\d]{6}$/i.test(color)?color.toUpperCase():null
}

export function stampSvg(id,color){
  const stamp=stampDesigns.find(d=>d.id===id)
  if(!stamp)throw new TypeError('印章款式不可用。')
  const ink=normalizeStampColor(color)
  if(!ink)throw new TypeError('请输入有效的印章颜色。')
  const font="system-ui,'Microsoft YaHei','PingFang SC','Noto Sans CJK SC',sans-serif"
  return '<svg xmlns="http://www.w3.org/2000/svg" width="216" height="94" viewBox="0 0 240 104" color="'+ink+'">'
    +'<g fill="none" stroke="'+ink+'" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">'
    +stamp.frame+stamp.symbol+(stamp.id==='keep'?'':'<path d="M75 32v40" opacity=".48"/>')+'</g>'
    +'<text x="146" y="53" text-anchor="middle" font-family="'+font+'" font-size="28" font-weight="750" letter-spacing="2" fill="'+ink+'">'+stamp.label+'</text>'
    +'<text x="146" y="72" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" font-weight="750" letter-spacing="2.3" fill="'+ink+'">'+stamp.caption+'</text></svg>'
}
