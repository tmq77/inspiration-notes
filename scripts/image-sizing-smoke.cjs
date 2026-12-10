const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {createHash}=require('node:crypto')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-image-sizing-'))
  const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const filename=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!filename.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      res.setHeader('Content-Type',mime[path.extname(filename)]||'application/octet-stream')
      res.end(await fs.readFile(filename))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'手账'),assets=path.join(root,'assets')
    await fs.mkdir(assets,{recursive:true})
    const file=path.join(root,'图片笔记.md'),asset=path.join(assets,'photo.png')
    await fs.writeFile(file,'# 图片排版\n\n![第一处](assets/photo.png "说明一")\n\n![第二处](assets/photo.png "说明二")\n\n这里有 ![行内](assets/photo.png) 图片。\n')
    await fs.writeFile(path.join(root,'另一个.md'),'# 另一篇\n')
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
    const encoded=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=240;c.height=120
      const ctx=c.getContext('2d')
      const gradient=ctx.createLinearGradient(0,0,240,120)
      gradient.addColorStop(0,'#544076');gradient.addColorStop(1,'#dba87b')
      ctx.fillStyle=gradient;ctx.fillRect(0,0,240,120)
      ctx.fillStyle='#fff5dd';ctx.beginPath();ctx.arc(175,42,20,0,Math.PI*2);ctx.fill()
      ctx.fillStyle='#623e68';ctx.beginPath();ctx.moveTo(0,120);ctx.lineTo(86,29);ctx.lineTo(162,120);ctx.fill()
      return c.toDataURL().split(',')[1]
    })
    const image=Buffer.from(encoded,'base64'),digest=buffer=>createHash('sha256').update(buffer).digest('hex')
    await fs.writeFile(asset,image)
    let exportHtml,exportPdf
    page.setDefaultTimeout(8000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSizeSmoke',async(method,args)=>{
      try{
        if(method==='exportDocument'){
          if(args[0]==='html')exportHtml=args[2]
          else exportPdf=args[2]
          return {ok:true,value:{name:'排版.'+args[0]}}
        }
        return {ok:true,value:await ws[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','exportDocument'].map(key=>[key,(...args)=>window.notesSizeSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const select=name=>page.locator('#tree-files').getByRole('button',{name,exact:true}).click()
    const dialog=page.getByRole('dialog',{name:'图片排版尺寸'})
    const change=async(img,size)=>{
      await img.click({button:'right'})
      await dialog.getByRole('button',{name:size+'%',exact:true}).click()
      if(size===50&&process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'094-image-size.png'),animations:'disabled'})
      await dialog.getByRole('button',{name:'应用',exact:true}).click()
    }
    const dims=loc=>loc.evaluate(img=>{const r=img.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),img.naturalWidth,img.naturalHeight]})
    const waitDims=async(img,w,h)=>{
      const deadline=Date.now()+8000
      await img.waitFor()
      while(Date.now()<deadline){
        const actual=await dims(img)
        if(actual.join()===[w,h,240,120].join())return
        await new Promise(r=>setTimeout(r,35))
      }
      assert.deepEqual(await dims(img),[w,h,240,120])
    }
    await select('图片笔记.md')
    const pm=page.locator('.ProseMirror')
    const visual1=pm.getByRole('img',{name:'第一处',exact:true})
    await waitDims(visual1,240,120)
    await change(visual1,50)
    await waitDims(visual1,120,60)
    assert.deepEqual(await dims(pm.getByRole('img',{name:'第二处',exact:true})),[240,120,240,120])
    await page.locator('#split').click()
    const preview=page.locator('#preview')
    const preview1=preview.locator('img[alt="第一处"]')
    const preview2=preview.locator('img[alt="第二处"]')
    const inline=preview.locator('img[alt="行内"]')
    await waitDims(preview1,120,60)
    await change(preview2,75);await waitDims(preview2,180,90)
    const source=page.locator('#source-pane .cm-content')
    await source.focus();await page.keyboard.press('Control+z');await waitDims(preview2,240,120)
    await source.focus();await page.keyboard.press('Control+Shift+z');await waitDims(preview2,180,90)
    await change(inline,25)
    await waitDims(inline,60,30)
    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const saved=await fs.readFile(file,'utf8')
    assert.match(saved,/!\[第一处\|0\.50\]\(assets\/photo\.png "说明一"\)/)
    assert.match(saved,/!\[第二处\|0\.75\]\(assets\/photo\.png "说明二"\)/)
    assert.match(saved,/!\[行内\|0\.25\]\(assets\/photo\.png\)/)
    assert.equal(digest(await fs.readFile(asset)),digest(image))
    await select('另一个.md');await select('图片笔记.md')
    await waitDims(preview1,120,60);await waitDims(preview2,180,90)
    await page.reload();await select('图片笔记.md')
    if(!await preview.isVisible())await page.locator('#split').click()
    await waitDims(preview1,120,60);await waitDims(preview2,180,90)
    await waitDims(inline,60,30)
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'094-image-size-result.png'),animations:'disabled'})
    for(const [name,f] of [['HTML',()=>exportHtml],['PDF',()=>exportPdf]]){
      await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
      await page.getByRole('dialog',{name:'导出当前笔记'}).getByRole('button',{name:new RegExp('导出 '+name)}).click()
      await page.getByText(new RegExp('已导出 排版\\.'+name.toLowerCase())).waitFor()
      const html=f()
      assert.equal(html.split(encoded).length-1,3)
      const printer=await browser.newPage()
      try{
        await printer.emulateMedia({media:name==='PDF'?'print':'screen'})
        await printer.setContent(html)
        const actual=await printer.locator('img').evaluateAll(imgs=>imgs.map(img=>{
          const r=img.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height),img.naturalWidth,img.naturalHeight]
        }))
        assert.deepEqual(actual,[[120,60,240,120],[180,90,240,120],[60,30,240,120]])
        const narrow=await printer.locator('.export-note').evaluate(article=>{
          article.style.width='160px';article.style.boxSizing='content-box'
          return [...article.querySelectorAll('img')].map(img=>Math.round(img.getBoundingClientRect().width))
        })
        assert.deepEqual(narrow,[80,120,40],'sizing is relative to the fitted image in a narrow document')
        if(name==='PDF')assert.match((await printer.pdf({format:'A4',printBackground:true})).subarray(0,5).toString(),/^%PDF-/)
      }finally{await printer.close()}
    }
    assert.deepEqual(errors,[])
    console.log('PASS: visual and split sizing with aspect ratio, single-step undo, restart, same SHA-256, identical embedded bytes, and print/HTML layout verified.')
  }finally{
    if(browser)await browser.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
