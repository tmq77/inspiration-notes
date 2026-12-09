const fs = require('node:fs/promises')
const { createHash } = require('node:crypto')

const invalid = () => Object.assign(new Error('只允许检测当前项目中的 Markdown 文件。'), { code:'INVALID' })
async function probeExternalNote(workspace,id,rel){
  if(typeof rel!=='string'||!rel.toLowerCase().endsWith('.md'))throw invalid()
  const file=await workspace.resolve(id,rel,'file')
  const st=await fs.lstat(file,{bigint:true})
  if(!st.isFile()||st.isSymbolicLink())throw invalid()
  // Metadata is advisory (network drives and some filesystems have coarser
  // timestamps). A renderer audit periodically checks the content SHA as well.
  const fingerprint=createHash('sha256')
    .update([st.dev,st.ino,st.size,st.ctimeNs,st.mtimeNs,st.birthtimeNs].join(':'))
    .digest('hex')
  return {fingerprint}
}
function registerExternalNoteRefresh(handle,{workspace}){
  handle('externalNoteProbe',(id,rel)=>probeExternalNote(workspace,id,rel))
}
module.exports={probeExternalNote,registerExternalNoteRefresh}
