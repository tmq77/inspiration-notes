export const MAX_INPUT=12*1024*1024
export const MAX_COPY=8*1024*1024
export const MAX_INSERT=6*1024*1024
export const MAX_EDIT=100

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
export function normalizeArea(x1,y1,x2,y2,area){
  if(![x1,y1,x2,y2].every(Number.isFinite))return null
  const x=clamp(Math.floor(Math.min(x1,x2)),area.x,area.x+area.w)
  const y=clamp(Math.floor(Math.min(y1,y2)),area.y,area.y+area.h)
  const r=clamp(Math.ceil(Math.max(x1,x2)),area.x,area.x+area.w)
  const b=clamp(Math.ceil(Math.max(y1,y2)),area.y,area.y+area.h)
  return r>x&&b>y?{x,y,w:r-x,h:b-y}:null
}
export function frameFor(width,height,area,horizontal,vertical){
  const scale=Math.min(width/area.w,height/area.h)
  const dx=(width-area.w*scale)/2,dy=(height-area.h*scale)/2
  return {
    x:area.x+clamp(Math.round((width*horizontal-dx)/scale),0,area.w),
    y:area.y+clamp(Math.round((height*vertical-dy)/scale),0,area.h)
  }
}
export function cropArea(source,ops){
  for(let i=ops.length-1;i>=0;i--)if(ops[i].type==='crop')return ops[i].rect
  return source
}
const png=Uint8Array.of(137,80,78,71,13,10,26,10)
const sof=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf])
export function readRasterSize(bytes){
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(bytes.length>=24&&png.every((x,i)=>x===bytes[i])&&d.getUint32(8)===13
    &&d.getUint32(12)===0x49484452)return {width:d.getUint32(16),height:d.getUint32(20),type:'image/png'}
  if(bytes.length>=4&&d.getUint16(0)===0xffd8){
    let at=2
    while(at+4<=bytes.length){
      if(bytes[at++]!==255)break
      while(bytes[at]===255)at++
      const marker=bytes[at++]
      if(marker===0xd9||marker===0xda||at+2>bytes.length)break
      if(marker===0x01||(marker>=0xd0&&marker<=0xd7))continue
      const size=d.getUint16(at)
      if(size<2||at+size>bytes.length)break
      if(sof.has(marker)&&size>=8)return {width:d.getUint16(at+5),height:d.getUint16(at+3),type:'image/jpeg'}
      at+=size
    }
  }
  throw new Error('请选择有效的 PNG 或 JPEG 截图。')
}
export function validateRasterSize({width,height}){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
    width>6000||height>6000||width*height>16_000_000)throw new Error('图片尺寸过大或无效。单边上限 6000 像素，总像素上限 1600 万。')
}
