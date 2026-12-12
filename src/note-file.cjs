const fs=require('node:fs/promises')
const {createHash}=require('node:crypto')

// Keep the content hash portable. This separate, local token belongs to the
// opened file, including when another empty file reuses its old path.
function fileIdentity(stat){
  return createHash('sha256').update([stat.dev,stat.ino,stat.birthtimeNs].join(':')).digest('hex')
}

async function stageNote(file,bytes,mode){
  const handle=await fs.open(file,'wx',mode)
  try{
    await handle.writeFile(bytes)
    await handle.sync()
    // Capture the incoming identity before publishing the file. Reading the
    // path after rename could accidentally adopt a subsequent external edit.
    return fileIdentity(await handle.stat({bigint:true}))
  }finally{await handle.close()}
}

module.exports={fileIdentity,stageNote}
