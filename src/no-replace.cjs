// Use one OS operation: an existence check followed by fs.rename can
// overwrite an item created by Explorer between the two operations.
const fs = require('node:fs/promises')
const path = require('node:path')
let native
const fail=(code,message)=>Object.assign(new Error(message),{code})
function load() {
  const koffi=require('koffi')
  switch(process.platform){
    case 'win32': {
      const k=koffi.load('kernel32.dll')
      const move=k.func('int __stdcall MoveFileExW(str16, str16, uint32_t)')
      // No REPLACE_EXISTING, no COPY_ALLOWED: same-volume, no clobber.
      return (src,dst)=>move(path.toNamespacedPath(src),path.toNamespacedPath(dst),0)!==0
    }
    case 'darwin': {
      const lib=koffi.load('/usr/lib/libSystem.B.dylib')
      const move=lib.func('int renamex_np(const char *, const char *, unsigned int)')
      return (src,dst)=>move(src,dst,4)===0 // RENAME_EXCL
    }
    case 'linux': {
      const lib=koffi.load(null)
      const move=lib.func('int renameat2(int, const char *, int, const char *, unsigned int)')
      return (src,dst)=>move(-100,src,-100,dst,1)===0 // AT_FDCWD, RENAME_NOREPLACE
    }
    default: throw new Error('Unsupported platform')
  }
}
async function noReplace(src,dst){
  try{native??=load()}
  catch{throw fail('NOREPLACE','当前系统无法安全地重命名或移动，未改动原文件。')}
  if(native(src,dst))return
  const occupied=await fs.lstat(dst).then(()=>true,()=>false)
  if(occupied)throw fail('EEXIST','目标目录中已有同名文件或文件夹。')
  throw fail('NOREPLACE','无法安全地完成操作。请确认文件未被占用，目标与原文件位于同一磁盘，且目录可写。')
}
module.exports={noReplace}
