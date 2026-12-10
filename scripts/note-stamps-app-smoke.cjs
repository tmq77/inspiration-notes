const {showNoteTools}=require('./note-tools-test.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {createServer}=require('node:http')
const {createHash}=require('node:crypto')
const {chromium}=require('playwright')
const {Workspace}=require('../src/workspace.cjs')
const hash=buffer=>createHash('sha256').update(buffer).digest('hex')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-stamps-app-'))
  const root=path.join(tmp,'旅行手账')
  const dist=path.resolve(process.env.APP_DIST??path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{res.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(asset)]||'application/octet-stream'}).end(await fs.readFile(asset))}
    catch{res.end()}
  })
  let browser
  try{
    await fs.mkdir(root)
    const file=path.join(root,'河边.md'),original='# 河边的傍晚\n\n散步的时候，捡到了一片银杏。\n\n这是一件值得记的小事。\n'
    await fs.writeFile(file,original)
    const workspace=new Workspace(path.join(tmp,'projects.json'));await workspace.add(root)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']})
    const page=await browser.newPage({viewport:{width:1330,height:820},reducedMotion:'reduce'})
    page.setDefaultTimeout(9000)
    const errors=[],exports={};page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('stampAppBridge',async(method,args)=>{
      try{
        if(method==='exportDocument'){
          exports[args[0]]=args[2]
          return {ok:true,value:{name:'河边.'+args[0]}}
        }
        return {ok:true,value:await workspace[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument'].map(key=>[key,(...args)=>window.stampAppBridge(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name:'河边.md',exact:true}).click()
    const pm=page.locator('.ProseMirror')
    await pm.locator('h1').waitFor()
    const dialog=page.getByRole('dialog',{name:'手账印章'})
    const toolbar=page.getByRole('button',{name:'段落',exact:true})
    const source=page.locator('#source-pane .cm-content'),preview=page.locator('#preview')
    const openContext=async locator=>{
      await locator.click({button:'right'})
      await page.getByRole('menuitem',{name:'插入手账印章…',exact:true}).click()
      await dialog.waitFor()
    }
    const apply=async()=>{
      await dialog.getByRole('button',{name:'插入印章',exact:true}).click()
      await dialog.waitFor({state:'hidden'})
    }
    await openContext(pm.getByText('这是一件值得记的小事。',{exact:true}))
    await dialog.getByRole('button',{name:'值得记',exact:true}).click()
    await dialog.getByRole('button',{name:'苔绿',exact:true}).click()
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'095-stamps-chooser.png')})
    await apply()
    await pm.locator('img[alt="手账印章：值得记"]').waitFor()
    assert.equal(await fs.readFile(file,'utf8'),original,'insertion only changes the current draft')
    await assert.rejects(fs.readdir(path.join(root,'assets')),error=>error.code==='ENOENT')
    await pm.focus();await page.keyboard.press('Control+z')
    await pm.locator('img[alt="手账印章：值得记"]').waitFor({state:'detached'})
    await openContext(pm.getByText('这是一件值得记的小事。',{exact:true}))
    await dialog.getByRole('button',{name:'值得记',exact:true}).click()
    const green=dialog.getByRole('textbox',{name:'HEX 色值'})
    await green.fill('#36634D')
    await apply()
    const kept=pm.locator('img[alt="手账印章：值得记"]')
    await kept.waitFor()
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'095-stamps-in-note.png')})
    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const savedFirst=await fs.readFile(file,'utf8')
    const matches=markdown=>[...markdown.matchAll(/!\[(手账印章：[^\]]+)\]\((assets\/img-[0-9a-f-]+\.png)\)/g)]
    const first=matches(savedFirst)
    assert.equal(first.length,1)
    assert.equal(first[0][1],'手账印章：值得记')
    const firstAsset=await fs.readFile(path.join(root,first[0][2]))
    assert.deepEqual([...firstAsset.subarray(0,8)],[137,80,78,71,13,10,26,10])
    assert.equal((await fs.readdir(path.join(root,'assets'))).length,1,'undone draft image was not written to disk')
    await page.locator('#split').click();await source.waitFor()
    await source.focus();await page.keyboard.press('Control+End')
    await showNoteTools(page);await toolbar.click()
    await page.getByRole('menuitem',{name:'插入手账印章…',exact:true}).click()
    await dialog.getByRole('button',{name:'今日',exact:true}).click()
    await dialog.getByRole('button',{name:'砖红',exact:true}).click()
    await apply()
    await preview.locator('img[alt="手账印章：今日"]').waitFor()
    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const recorded=matches(await fs.readFile(file,'utf8'))
    assert.deepEqual(recorded.map(m=>m[1]),['手账印章：值得记','手账印章：今日'])
    assert.equal(hash(await fs.readFile(path.join(root,first[0][2]))),hash(firstAsset))
    await page.reload()
    await preview.locator('img[alt="手账印章：今日"]').waitFor()
    for(const format of ['html','pdf']){
      await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
      await page.getByRole('dialog',{name:'导出当前笔记'}).getByRole('button',{name:new RegExp('导出 '+format.toUpperCase())}).click()
      await page.getByText('已导出 河边.'+format+'。',{exact:true}).waitFor()
      assert.ok(exports[format].includes(firstAsset.toString('base64')),'an export embeds original PNG bytes')
      const media=await browser.newPage()
      try{
        await media.emulateMedia({media:format==='pdf'?'print':'screen'})
        await media.setContent(exports[format])
        const img=media.locator('img[alt="手账印章：值得记"]');await img.waitFor()
        assert.deepEqual(await img.evaluate(async image=>{await image.decode();return [image.naturalWidth,image.naturalHeight]}),[216,94])
        if(format==='pdf')assert.match((await media.pdf({format:'A4',printBackground:true})).subarray(0,5).toString(),/^%PDF-/)
      }finally{await media.close()}
    }
    assert.deepEqual(errors,[])
    console.log('PASS: stamps via right-click and paragraph menu, visual undo, split insert, ordinary relative PNG, restart, original PNG bytes in offline HTML/PDF.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{force:true,recursive:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
