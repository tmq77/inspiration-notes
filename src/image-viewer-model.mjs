const clamp=(value,min,max)=>Math.min(Math.max(value,min),max)
export const localRaster=value=>typeof value==='string'&&/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,[\w+/]+={0,2}$/i.test(value)
export const fitImage=(frame,image)=>Math.min(1,frame.w/image.w,frame.h/image.h)
export function panImage(frame,image,{scale,x,y}){
  const limitX=Math.max(0,(image.w*scale-frame.w)/2),limitY=Math.max(0,(image.h*scale-frame.h)/2)
  return {scale,x:clamp(x,-limitX,limitX),y:clamp(y,-limitY,limitY)}
}
export function zoomAt(frame,image,position,scale,point={x:0,y:0}){
  const target=clamp(scale,fitImage(frame,image),8),ratio=target/position.scale
  return panImage(frame,image,{scale:target,x:point.x+(position.x-point.x)*ratio,y:point.y+(position.y-point.y)*ratio})
}
export const nextImage=(index,direction,count)=>clamp(index+direction,0,Math.max(0,count-1))
