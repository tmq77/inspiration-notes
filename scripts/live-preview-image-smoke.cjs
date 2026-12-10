const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {deflateSync,crc32}=require('node:zlib')
const assert=require('node:assert/strict')

const MiB=1024**2
const legacy=process.env.PREVIEW_CONTROL==='legacy'
const packageDist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
function png(width,height,colour){
  const chunk=(kind,body)=>{
    const data=Buffer.concat([Buffer.from(kind),body])
    const header=Buffer.alloc(4),tail=Buffer.alloc(4)
    header.writeUInt32BE(body.length);tail.writeUInt32BE(crc32(data))
    return Buffer.concat([header,data,tail])
  }
  const row=Buffer.alloc(width*4+1)
  const pixel=Buffer.from([...colour,255])
  for(let i=1;i<row.length;i+=4)pixel.copy(row,i)
  const data=Buffer.alloc(row.length*height)
  for(let y=0;y<height;y++)row.copy(data,y*row.length)
  const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(data,{level:0})),chunk('IEND',Buffer.alloc(0))])
}
;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-live-images-'))
  const dist=path.resolve(packageDist)
  const server=createServer(async(req,res)=>{
    const filename=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!filename.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{
      res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript','.ttf':'font/ttf','.woff2':'font/woff2'})[path.extname(filename)]||'application/octet-stream')
      res.end(await fs.readFile(filename))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'图文笔记')
    await fs.mkdir(path.join(root,'assets'),{recursive:true})
    const first=path.join(root,'assets','a.png'),second=path.join(root,'assets','b.png')
    const a=png(1120,1170,[85,108,172])
    const b=png(1400,936,[60,140,115])
    const replacement=png(1120,1170,[190,56,90])
    assert.ok(a.length<=6*MiB&&b.length<=6*MiB)
    assert.ok(a.length+b.length>=10*MiB&&a.length+b.length<10.1*MiB)
    assert.equal(a.length,replacement.length)
    await Promise.all([fs.writeFile(first,a),fs.writeFile(second,b)])
    const md='# 两张本地图\n\n初始段落\n\n![图一](assets/a.png)\n\n![图二](assets/b.png)\n'
    await fs.writeFile(path.join(root,'样例.md'),md)
    const ws=new Workspace(path.join(tmp,'roots.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1280,height:880},reducedMotion:'reduce'})
    page.setDefaultTimeout(15000)
    const seen=[],errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('previewIPC',async(method,args)=>{
      try {
        const value=await ws[method](...args)
        if(method==='imagePreview'||method==='image')seen.push({method,ref:args[2],data:Boolean(method==='image'?value:value.data)})
        return {ok:true,value}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(legacyMode=>{
      const methods=['projects','list','read','save','image','notePaths']
      if(!legacyMode)methods.push('imagePreview')
      window.notes=Object.fromEntries(methods.map(k=>[k,(...args)=>window.previewIPC(k,args)]))
      window.notes.dirty=()=>{}
    },legacy)
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name:'样例.md',exact:true}).click()
    await page.locator('#split').click()
    const source=page.locator('#source-pane .cm-content')
    const initial=await page.evaluate(()=>performance.now())
    const waitImages=()=>page.waitForFunction(()=>{
      const list=[...document.querySelectorAll('#preview img[data-note-image]')]
      return list.length===2&&list.every(i=>i.complete&&i.naturalWidth>0)
    })
    const currentPixel=(alt)=>page.evaluate(name=>{
      const img=[...document.querySelectorAll('#preview img')].find(i=>i.alt===name)
      if(!img?.complete||!img.naturalWidth)return null
      const canvas=document.createElement('canvas');canvas.width=1;canvas.height=1
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,1,1)
      return [...ctx.getImageData(0,0,1,1).data]
    },alt)
    await waitImages()
    assert.equal(await page.getByRole('button',{name:'预览光标附近'}).count(),0,'fixture must be a live preview')
    if(!legacy)assert.deepEqual(seen.filter(x=>x.method==='imagePreview'&&x.data).map(x=>x.ref).sort(),['assets/a.png','assets/b.png'])
    assert.deepEqual(await currentPixel('图一'),[85,108,172,255])
    const opened=Math.round(await page.evaluate(t=>performance.now()-t,initial))
    const before=seen.length
    const timings=[]
    for(let i=1;i<=3;i++){
      const start=Date.now()
      await source.focus()
      await page.keyboard.press('Control+Home');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown')
      await page.keyboard.press('End')
      await page.keyboard.insertText(' 第'+i+'次')
      await page.locator('#preview').getByText(new RegExp('第'+i+'次')).waitFor()
      await waitImages()
      timings.push(Date.now()-start)
    }
    const edits=seen.slice(before)
    if(legacy){
      assert.equal(edits.filter(x=>x.method==='image'&&x.data).length,6,'legacy reads both bytes on each of three paints')
      assert.deepEqual(errors,[])
      console.log(JSON.stringify({legacy:true,markdownBytes:Buffer.byteLength(md),imageBytes:a.length+b.length,initialImagesMs:opened,editToUpdatedImagesMs:timings,imageByteReadsDuringThreeRepaints:6}))
      console.log('PASS: legacy control rereads both images in each of three live paints.')
      return
    }
    assert.equal(edits.filter(x=>x.data).length,0,'three actual paints should not reread image bytes')
    assert.equal(edits.filter(x=>x.method==='imagePreview').length,6,'six cheap freshness probes')
    const replaced=seen.length
    const oldStat=await fs.stat(first)
    await fs.writeFile(first+'.replace',replacement);await fs.utimes(first+'.replace',oldStat.atime,oldStat.mtime)
    await fs.rename(first+'.replace',first)
    assert.deepEqual(await currentPixel('图一'),[85,108,172,255])
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    const pixelMatches=async()=>{
      for(let i=0;i<100;i++){
        if((await currentPixel('图一'))?.[0]===190)return true
        await new Promise(r=>setTimeout(r,90))
      }
      return false
    }
    assert.equal(await pixelMatches(),true,'same-path replacement should refresh after returning to the window')
    assert.deepEqual(await currentPixel('图一'),[190,56,90,255])
    assert.deepEqual(await currentPixel('图二'),[60,140,115,255])
    assert.deepEqual(seen.slice(replaced).filter(x=>x.data).map(x=>x.ref),['assets/a.png'])
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({markdownBytes:Buffer.byteLength(md),imageBytes:a.length+b.length,initialImagesMs:opened,editToUpdatedImagesMs:timings,imageByteReadsDuringThreeRepaints:0,replacementRead:'assets/a.png'}))
    console.log('PASS: live preview of 10 MiB of local images, three real paints, unchanged bytes retained, same-path replacement isolated.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
