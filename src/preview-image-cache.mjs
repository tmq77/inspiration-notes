/** Save byte transfers, not metadata validation. No draft images enter this cache. */
export function createPreviewImageCache({load,maxBytes=32*1024*1024,maxEntries=64}){
  const entries=new Map(), pending=new Map()
  let bytes=0
  function remove(key){
    const entry=entries.get(key)
    if(entry){entries.delete(key);bytes-=entry.weight}
  }
  function remember(key,version,data){
    remove(key)
    // Budget for UTF-16 even on runtimes that compress ASCII strings.
    const weight=2*data.length
    if(weight>maxBytes||maxEntries<1)return
    entries.set(key,{version,data,weight})
    bytes+=weight
    while(bytes>maxBytes||entries.size>maxEntries)remove(entries.keys().next().value)
  }
  function resolve(id,note,ref,{refresh=false}={}){
    const key=JSON.stringify([id,note,ref])
    const current=pending.get(key)
    if(current&&!refresh)return current.promise
    const known=entries.get(key)
    const request={}
    const newer=()=>pending.get(key)?.promise??entries.get(key)?.data??''
    request.promise=Promise.resolve().then(()=>load(id,note,ref,known?.version??null)).then(result=>{
      if(pending.get(key)!==request)return newer()
      if(typeof result?.version!=='string'){remove(key);return ''}
      const data=typeof result.data==='string'?result.data:
        result.version===known?.version?known.data:''
      if(!data){remove(key);return ''}
      remember(key,result.version,data)
      return data
    },()=>{
      if(pending.get(key)!==request)return newer()
      remove(key)
      return ''
    }).finally(()=>{if(pending.get(key)===request)pending.delete(key)})
    pending.set(key,request)
    return request.promise
  }
  return {resolve}
}
