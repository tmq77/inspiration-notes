import { createHash,randomUUID } from 'node:crypto'
import { mkdir,readFile,rename,rm,writeFile } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const fontAssets=Object.freeze([
  Object.freeze({
    name:'LXGW975YuanSC-400W.ttf',size:14525950,
    sha256:'d14f5a453a221525f0db4887412712cbc03a84d0dc44ce2d22d51d1c136ed9a1',
    url:'https://github.com/lxgw/975Yuan/releases/download/26.07.26/LXGW975YuanSC-400W.ttf'
  }),
  Object.freeze({
    name:'SourceHanSerifCN-Regular.otf',size:11626108,
    sha256:'3754ea669c530e2473354f8f6d9f79680a44d7e26ec7d00eeabee4a7e0753c5d',
    url:'https://raw.githubusercontent.com/adobe-fonts/source-han-serif/2.003R/SubsetOTF/CN/SourceHanSerifCN-Regular.otf'
  })
])
const sha=b=>createHash('sha256').update(b).digest('hex')

export async function ensureFont(dir,asset,download=fetch){
  const dest=join(dir,asset.name)
  try{
    const cache=await readFile(dest)
    if(cache.length===asset.size&&sha(cache)===asset.sha256)return 'cached'
  }catch(e){if(e.code!=='ENOENT')throw e}
  const response=await download(asset.url,{signal:AbortSignal.timeout(90_000)})
  if(!response.ok||!response.body)throw new Error('字体下载失败（HTTP '+response.status+'）：'+asset.name)
  let n=0
  const chunks=[]
  for await(const bytes of response.body){
    n+=bytes.byteLength
    if(n>asset.size)throw new Error('字体大小超出预期：'+asset.name)
    chunks.push(bytes)
  }
  if(n!==asset.size)throw new Error('字体大小与锁定值不符：'+asset.name)
  const font=Buffer.concat(chunks,n)
  if(sha(font)!==asset.sha256)throw new Error('字体 SHA-256 校验失败：'+asset.name)
  await mkdir(dir,{recursive:true})
  const temporary=join(dir,'.'+asset.name+'.'+randomUUID()+'.tmp')
  try{
    await writeFile(temporary,font,{flag:'wx'})
    await rename(temporary,dest)
  }finally{await rm(temporary,{force:true}).catch(()=>{})}
  return 'downloaded'
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const dir=fileURLToPath(new URL('../src/fonts/',import.meta.url))
  try{
    await Promise.all(fontAssets.map(async a=>{console.log('[fonts] '+a.name+': '+await ensureFont(dir,a))}))
  }catch(e){console.error(e.message);process.exitCode=1}
}
