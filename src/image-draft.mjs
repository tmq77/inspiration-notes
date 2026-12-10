const TYPES=new Map([
  ['image/png','png'],['image/jpeg','jpg'],['image/webp','webp'],['image/gif','gif']
])
const EXT={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif'}
const MAX_IMAGE=6*1024*1024
const MAX_BATCH=24*1024*1024
const MAX_ITEMS=12
export function stagedPayload(images,refs){
  return [...images.values()].filter(a=>refs.has(a.src)).map(({name,bytes})=>({name,bytes}))
}
function asDataURL(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(new Error('无法读取图片。'))
    reader.onload=()=>resolve(reader.result)
    reader.readAsDataURL(blob)
  })
}
export async function prepareImages(files,current){
  if(!files.length)return []
  const batch=[]
  let size=[...current.values()].reduce((n,a)=>n+a.bytes.length,0)
  if(files.length+current.size>MAX_ITEMS)throw new Error('一份草稿最多可暂存 12 张图片，请先保存。')
  for(const file of files){
    const type=file.type.toLowerCase()||EXT[file.name.split('.').at(-1).toLowerCase()]
    const ext=TYPES.get(type)
    if(!ext)throw new Error('只支持 PNG、JPEG、WebP 和 GIF 图片。')
    if(!file.size||file.size>MAX_IMAGE)throw new Error('单张图片须小于或等于 6 MiB。')
    size+=file.size
    if(size>MAX_BATCH)throw new Error('当前草稿的待保存图片超过 24 MiB。')
    const name='img-'+crypto.randomUUID()+'.'+ext
    const bytes=new Uint8Array(await file.arrayBuffer())
    const preview=await asDataURL(new Blob([bytes],{type}))
    const probe=new Image();probe.src=preview
    try{await probe.decode()}catch{throw new Error('图片无法读取或格式无效。')}
    // The validated browser dimensions include image orientation. Keep them
    // in memory, not in persisted attachments or the Markdown reference.
    const geometry={width:probe.naturalWidth,height:probe.naturalHeight}
    batch.push({name,src:'assets/'+name,bytes,preview,geometry})
  }
  return batch
}
