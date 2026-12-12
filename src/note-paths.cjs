const fs=require('node:fs/promises')
const order=new Intl.Collator(undefined,{numeric:true})
const stamp=s=>[s.dev,s.ino,s.mtimeNs,s.ctimeNs,s.birthtimeNs].join(':')
const limits={notes:20000,entries:40000,characters:4*1024*1024}
const auditMs=30000

async function readFolder(folder,remaining,validName,signal){
  const entries=[]
  let count=0
  for await(const item of await fs.opendir(folder)){
    signal?.throwIfAborted()
    if(++count>remaining)break
    if(item.isSymbolicLink()||item.name.startsWith('.'))continue
    if(!item.isDirectory()&&!(item.isFile()&&/\.md$/i.test(item.name)))continue
    try{validName(item.name)}catch{continue}
    entries.push({name:item.name,dir:item.isDirectory()})
  }
  return {entries,count}
}

// Retain just the most recent project's names in memory. Every scan resolves
// reachable folders again. Write operations use fresh directory listings.
class NotePaths{
  #snapshot
  #generation=0
  async list(id,resolveDir,validName,{cached=false,maxNotes=limits.notes,maxEntries=limits.entries,signal}={}){
    maxNotes=Math.min(maxNotes,limits.notes)
    maxEntries=Math.min(maxEntries,limits.entries)
    const ticket=cached?++this.#generation:0
    const root=await resolveDir('')
    const previous=this.#snapshot
    const reuse=cached&&previous?.id===id&&previous.root===root&&previous.maxEntries===maxEntries&&previous.maxNotes===maxNotes
    const folders=new Map(),pending=[''],paths=[]
    let scanned=0,characters=0,truncated=false,unchanged=reuse
    scan: for(let i=0;i<pending.length;i++){
      signal?.throwIfAborted()
      const rel=pending[i]
      let record
      try{
        const folder=rel?await resolveDir(rel):root
        const available=maxEntries-scanned
        const fingerprint=cached?stamp(await fs.lstat(folder,{bigint:true})):null
        const prior=reuse&&previous.folders.get(rel)
        if(prior&&prior.stamp===fingerprint&&Date.now()-prior.checkedAt<auditMs&&prior.count<=available){
          record=prior
        }else{
          unchanged=false
          record=await readFolder(folder,available,validName,signal)
          if(cached){
            record.stamp=fingerprint
            record.checkedAt=Date.now()
          }
        }
      }catch(error){
        if(!rel||!['ENOENT','ENOTDIR','EACCES','EPERM','INVALID'].includes(error.code))throw error
        unchanged=false;truncated=true
        continue
      }
      if(cached)folders.set(rel,record)
      scanned+=record.count
      for(const entry of record.entries){
        const next=rel?rel+'/'+entry.name:entry.name
        if(next.length>4096){truncated=true;continue}
        characters+=next.length
        if(characters>limits.characters){truncated=true;break scan}
        if(entry.dir)pending.push(next)
        else{
          if(paths.length>=maxNotes){truncated=true;break scan}
          paths.push(next)
        }
      }
      if(scanned>maxEntries){truncated=true;break}
    }
    signal?.throwIfAborted()
    if(unchanged&&!truncated)return {paths:previous.paths.slice(),truncated:false}
    paths.sort(order.compare)
    if(cached&&ticket===this.#generation){
      this.#snapshot=truncated?null:{id,root,maxNotes,maxEntries,folders,paths:paths.slice()}
    }
    return {paths,truncated}
  }
}
module.exports={NotePaths,compareNoteNames:order.compare}
