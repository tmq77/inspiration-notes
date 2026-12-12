const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {TextDecoder}=require('node:util')

const HEADER_LIMIT=16_384
const RESULT_LIMIT=6*1024*1024
const RECOVERABLE=new Set(['ENOENT','ENOTDIR','EACCES','EPERM','INVALID','ELOOP','EBUSY'])
const opening=/^(?:\xef\xbb\xbf)?---[ \t]*(?:\r\n|\r|\n)/
const closing=/^(?:---|\.\.\.)[ \t]*(?:\r\n|\r|\n|$)/

async function readHead(workspace,id,rel) {
  let file
  try {
    const pathname=await workspace.resolve(id,rel,'file')
    const initial=await fs.lstat(pathname)
    if(!initial.isFile()||initial.isSymbolicLink()||initial.nlink>1) return {}
    file=await fs.open(pathname,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0))
    const opened=await file.stat()
    if(!opened.isFile()||opened.dev!==initial.dev||opened.ino!==initial.ino||
        opened.nlink>1||await workspace.resolve(id,rel,'file')!==pathname) return {}
    const canonical=await fs.lstat(pathname)
    if(canonical.isSymbolicLink()||canonical.dev!==opened.dev||canonical.ino!==opened.ino) return {}
    // Latin1 keeps offsets equal to byte positions and avoids decoding the body
    // at all; only the bounded, exactly sliced UTF-8 header is returned.
    const bytes=Buffer.allocUnsafe(HEADER_LIMIT+1)
    let length=0
    async function fill(limit) {
      while(length<limit) {
        const {bytesRead}=await file.read({buffer:bytes,offset:length,length:limit-length,position:length})
        if(!bytesRead) break
        length+=bytesRead
      }
    }
    await fill(128)
    const leading=bytes.toString('latin1',0,length)
    if(!opening.test(leading) && !/^(?:\xef\xbb\xbf)?---[ \t]*$/.test(leading)) return {}
    await fill(bytes.length)
    const prefix=bytes.toString('latin1',0,length)
    const start=opening.exec(prefix)
    if(!start) return {truncated:/^(?:\xef\xbb\xbf)?---[ \t]*$/.test(prefix)&&length>=HEADER_LIMIT}
    let i=start[0].length
    const eol=/\r\n|\n|\r/g
    while(i<length) {
      const match=closing.exec(prefix.slice(i))
      if(match) {
        const end=i+match[0].length
        if(end>HEADER_LIMIT) return {truncated:true}
        const head=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(0,end))
        return {head,size:end}
      }
      eol.lastIndex=i
      const newline=eol.exec(prefix)
      if(!newline) break
      i=newline.index+newline[0].length
    }
    return {truncated:length>=HEADER_LIMIT}
  } catch(e) {
    if(RECOVERABLE.has(e.code)||e.code==='ERR_ENCODING_INVALID_ENCODED_DATA') return {}
    throw e
  } finally {
    await file?.close()
  }
}

function registerNoteTagActions(handle,{workspace}) {
  const active=new Map()
  handle('noteTagHeads', async id=>{
    if(active.has(id)) return active.get(id)
    const run=async()=>{
      const {paths,truncated:limited}=await workspace.notePaths(id,{cached:true,maxNotes:6000})
      const entries=[]
      let truncated=limited, total=0
      for(let i=0;i<paths.length;i+=8) {
        const batch=paths.slice(i,i+8)
        const heads=await Promise.all(batch.map(rel=>readHead(workspace,id,rel)))
        for(const [j,result] of heads.entries()) {
          truncated ||= Boolean(result.truncated)
          if(!result.head) continue
          total+=result.size+Buffer.byteLength(batch[j])
          if(total>RESULT_LIMIT) return {entries,truncated:true}
          entries.push({rel:batch[j],head:result.head})
        }
      }
      return {entries,truncated}
    }
    const pending=run()
    active.set(id,pending)
    try {return await pending}finally{active.delete(id)}
  })
}

module.exports={registerNoteTagActions}
