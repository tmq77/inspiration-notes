// Rebuild the checked-in Windows ICO from the app's own brand mark.
const fs=require('node:fs/promises')
const path=require('node:path')
const {chromium}=require('playwright')

async function main(){
  const project=path.join(__dirname,'..')
  const svg=await fs.readFile(path.join(project,'src/brand.svg'),'utf8')
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
  const sizes=[16,20,24,32,40,48,64,128,256]
  const header=Buffer.alloc(6+16*sizes.length);header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4)
  const entries=[]
  try{
    const page=await browser.newPage({deviceScaleFactor:1})
    await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block;width:100vw;height:100vh}</style>'+svg)
    for(const [i,size] of sizes.entries()){
      await page.setViewportSize({width:size,height:size})
      const png=await page.screenshot({omitBackground:true})
      const at=6+i*16
      header[at]=header[at+1]=size===256?0:size
      header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6);header.writeUInt32LE(png.length,at+8)
      header.writeUInt32LE(header.length+entries.reduce((n,b)=>n+b.length,0),at+12)
      entries.push(png)
    }
  }finally{await browser.close()}
  await fs.mkdir(path.join(project,'build'),{recursive:true})
  await fs.writeFile(path.join(project,'build/icon.ico'),Buffer.concat([header,...entries]))
  const png=entries[sizes.indexOf(128)]
  const snapshot="// Generated from brand.svg by scripts/make-windows-icon.cjs\n"+
    "module.exports='data:image/png;base64,"+png.toString('base64')+"'\n"
  await fs.writeFile(path.join(project,'src/brand-window.cjs'),snapshot)
}
main().catch(e=>{console.error(e);process.exitCode=1})
