// Layout metadata only. The existing decoder remains responsible for validating
// actual insertions; unknown/truncated headers simply use normal image layout.
const prefixLimit=256*1024
const rasterData=/^data:image\/(?:png|jpeg|webp|gif);base64,/i
const sized=(width,height)=>Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=100000&&height<=100000?{width,height}:null

function orientation(view,start,end){
  // TIFF IFD0 orientation in JPEG APP1 Exif. Never read outside its segment.
  if(start+14>end||view.getUint32(start)!==0x45786966||view.getUint16(start+4)!==0)return 1
  const base=start+6,bom=view.getUint16(base),le=bom===0x4949
  if((!le&&bom!==0x4d4d)||view.getUint16(base+2,le)!==42)return 1
  const ifd=base+view.getUint32(base+4,le)
  if(ifd+2>end)return 1
  const count=Math.min(view.getUint16(ifd,le),Math.floor((end-ifd-2)/12))
  for(let i=0;i<count;i++){
    const entry=ifd+2+i*12
    if(view.getUint16(entry,le)===274&&view.getUint16(entry+2,le)===3&&view.getUint32(entry+4,le)===1)
      return view.getUint16(entry+8,le)
  }
  return 1
}

export function imageDimensions(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<10)return null
  const n=Math.min(bytes.length,prefixLimit),v=new DataView(bytes.buffer,bytes.byteOffset,n)
  const u24=i=>bytes[i]+bytes[i+1]*256+bytes[i+2]*65536
  if(n>=24&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(8)===13&&v.getUint32(12)===0x49484452)
    return sized(v.getUint32(16),v.getUint32(20))
  if(v.getUint32(0)===0x47494638&&(bytes[4]===55||bytes[4]===57)&&bytes[5]===97)
    return sized(v.getUint16(6,true),v.getUint16(8,true))
  if(n>=25&&v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57454250){
    const kind=v.getUint32(12),length=v.getUint32(16,true)
    if(kind===0x56503858&&n>=30&&length>=10)return sized(1+u24(24),1+u24(27))
    if(kind===0x5650384c&&length>=5&&bytes[20]===47){
      const packed=v.getUint32(21,true)
      return sized((packed&0x3fff)+1,((packed>>>14)&0x3fff)+1)
    }
    if(kind===0x56503820&&n>=30&&length>=10&&u24(23)===0x2a019d)
      return sized(v.getUint16(26,true)&0x3fff,v.getUint16(28,true)&0x3fff)
  }
  if(v.getUint16(0)===0xffd8){
    let orient=1,i=2
    while(i+4<=n&&bytes[i++]===255){
      while(i<n&&bytes[i]===255)i++
      if(i+3>n)return null
      const marker=bytes[i++]
      if(marker===0xda||marker===0xd9)return null
      if(marker===1||marker>=0xd0&&marker<=0xd7)continue
      const length=v.getUint16(i),end=i+length
      if(length<2||end>n)return null
      if(marker===0xe1)orient=orientation(v,i+2,end)
      if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker)&&length>=8){
        const h=v.getUint16(i+3),w=v.getUint16(i+5)
        return orient>=5&&orient<=8?sized(h,w):sized(w,h)
      }
      i=end
    }
  }
  return null
}

export function imageDataDimensions(url){
  if(typeof url!=='string')return null
  const match=rasterData.exec(url)
  if(!match)return null
  try{
    const start=match[0].length
    const decode=count=>Uint8Array.from(atob(url.slice(start,start+count)),c=>c.charCodeAt(0))
    const first=decode(48),size=imageDimensions(first)
    return size||first[0]===255&&first[1]===216&&imageDimensions(decode(Math.ceil(prefixLimit/3)*4))||null
  }catch{return null}
}

export function applyImageGeometry(img,size){
  if(!size)return false
  img.setAttribute('width',size.width)
  img.setAttribute('height',size.height)
  return true
}

export function setLocalImageSource(img,url,geometry){
  applyImageGeometry(img,geometry??imageDataDimensions(url))
  img.src=url
}
