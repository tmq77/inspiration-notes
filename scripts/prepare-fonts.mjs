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
  }),
  Object.freeze({
    name:'LXGWWenKai-Regular.ttf',size:25928940,
    sha256:'2d73eea94ad808999d90c0000c239a84a33b09d4bc6ab6c5b8bbf1eda8a7fc8b',
    url:'https://github.com/lxgw/LxgwWenKai/releases/download/v1.530/LXGWWenKai-Regular.ttf'
  }),
  Object.freeze({
    name:'SourceHanSansCN-Regular.otf',size:8429224,
    sha256:'e2bc8a2e7f37474b774fff8db758681ece40bb6947a90d571bce9dd60671a8e4',
    url:'https://raw.githubusercontent.com/adobe-fonts/source-han-sans/2.005R/SubsetOTF/CN/SourceHanSansCN-Regular.otf'
  }),
  Object.freeze({
    name:'JetBrainsMono-Regular.woff2',size:92164,
    sha256:'a9cb1cd82332b23a47e3a1239d25d13c86d16c4220695e34b243effa999f45f2',
    url:'https://raw.githubusercontent.com/JetBrains/JetBrainsMono/v2.304/fonts/webfonts/JetBrainsMono-Regular.woff2'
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
