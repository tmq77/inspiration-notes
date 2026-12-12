const {showNoteTools,showEditorModes}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-image-geometry-'))
  const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const filename=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!filename.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript'})[path.extname(filename)]||'application/octet-stream');res.end(await fs.readFile(filename))}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'本地手账')
    await fs.mkdir(root)
    for(const file of ['视觉.md','双栏.md'])await fs.writeFile(path.join(root,file),'# 图文排版\n\n起点\n\n下方锚点\n')
    const ws=new Workspace(path.join(tmp,'config.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1480,height:950},reducedMotion:'reduce'})
    await page.exposeFunction('geometryIPC',async(method,args)=>{
      try{return {ok:true,value:await ws[method](...args)}}catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths'].map(k=>[k,(...args)=>window.geometryIPC(k,args)]))
      const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
      const attr=Element.prototype.setAttribute
      const held=new Map()
      function hold(img,url){
        if(window.geometryHold&&img instanceof HTMLImageElement&&typeof url==='string'&&url.startsWith('data:image/png;')&&(img.isConnected||img.hasAttribute('data-type')||img.hasAttribute('data-note-image'))){
          held.set(img,url);return true
        }
        return false
      }
      Object.defineProperty(HTMLImageElement.prototype,'src',{...src,set(url){if(!hold(this,url))src.set.call(this,url)}})
      Element.prototype.setAttribute=function(key,value){
        if(key==='src'&&hold(this,value))return
        return attr.call(this,key,value)
      }
      window.geometryRelease=()=>{
        window.geometryHold=false
        for(const [img,url] of held)src.set.call(img,url)
        held.clear()
      }
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const encoded=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=174;c.height=96
      const ctx=c.getContext('2d');ctx.fillStyle='#556cac';ctx.fillRect(0,0,174,96)
      return c.toDataURL().split(',')[1]
    })
    const select=name=>page.locator('#tree-files').getByRole('button',{name,exact:true}).click()
    for(const mode of ['visual','split']){
      const file=mode==='visual'?'视觉.md':'双栏.md'
      await select(file)
      if(mode==='visual'){await showEditorModes(page);await page.locator('#visual').click()}
      else if(await page.locator('#split').getAttribute('aria-pressed')!=='true')await page.locator('#split').click()
      const surface=mode==='visual'?'.ProseMirror':'#preview'
      const dropFrom=mode==='visual'?'.ProseMirror':'#source-pane .cm-content'
      const target=page.locator(dropFrom).getByText('起点',{exact:true})
      await target.waitFor()
      const box=await target.boundingBox()
      await page.evaluate(({selector,encoded,x,y})=>{
        window.geometryHold=true
        const transfer=new DataTransfer()
        transfer.items.add(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],'mark.png',{type:'image/png'}))
        document.querySelector(selector).dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:x,clientY:y}))
      },{selector:dropFrom,encoded,x:box.x+Math.min(box.width-1,12),y:box.y+box.height/2})
      const image=page.locator(surface+' img[width="174"][height="96"]').first()
      const tail=page.locator(surface).getByText('下方锚点',{exact:true})
      const metrics=()=>image.evaluate(img=>[img.naturalWidth,img.getBoundingClientRect().width,img.getBoundingClientRect().height])
      await image.waitFor()
      assert.deepEqual(await metrics(),[0,174,96])
      const top=await tail.evaluate(el=>el.getBoundingClientRect().top)
      await page.evaluate(()=>window.geometryRelease())
      await image.evaluate(img=>img.decode())
      assert.deepEqual(await metrics(),[174,174,96])
      const after=await tail.evaluate(el=>el.getBoundingClientRect().top)
      assert.ok(Math.abs(after-top)<=1,'loading decoded pixels unexpectedly moved following text in '+mode+' from '+top+' to '+after)
      await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
      await page.getByText('✓ 已保存',{exact:true}).waitFor()
      const markdown=await fs.readFile(path.join(root,file),'utf8')
      const relative=/!\[\]\((assets\/[^)]+\.png)\)/.exec(markdown)?.[1]
      assert.ok(relative,'original, dimension-free Markdown attachment syntax')
      assert.deepEqual(await fs.readFile(path.join(root,relative)),Buffer.from(encoded,'base64'))
    }
    const source=page.locator('#source-pane .cm-content')
    const changed=source.getByText('下方锚点',{exact:true})
    await changed.click()
    await page.keyboard.press('End')
    const point=await changed.boundingBox()
    await page.evaluate(({x,y,encoded})=>{
      const read=File.prototype.arrayBuffer
      File.prototype.arrayBuffer=function(){
        File.prototype.arrayBuffer=read
        return new Promise((resolve,reject)=>{window.finishDrop=()=>read.call(this).then(resolve,reject)})
      }
      const dt=new DataTransfer()
      dt.items.add(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],'later.png',{type:'image/png'}))
      document.querySelector('#source-pane .cm-content').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}))
    },{x:point.x+4,y:point.y+point.height/2,encoded})
    await page.waitForFunction(()=>typeof window.finishDrop==='function')
    await page.keyboard.insertText('保留编辑')
    await page.evaluate(()=>window.finishDrop())
    await page.getByText('拖放位置已变化，请把图片重新拖到正文。',{exact:true}).waitFor()
    assert.match(await source.innerText(),/下方锚点保留编辑/)
    assert.equal(await page.locator('#preview img').count(),1)
    console.log('PASS: delayed pixels held geometry and following text in both editors, stale drops cancelled, Markdown and PNG unchanged.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
