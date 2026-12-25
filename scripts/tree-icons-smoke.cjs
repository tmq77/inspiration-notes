const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-tree-icons-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const notes=path.join(temp,'暮光手账')
    await fs.mkdir(path.join(notes,'每周计划'),{recursive:true})
    await fs.mkdir(path.join(notes,'灵感收件箱'))
    await fs.writeFile(path.join(notes,'日常随笔.md'),'# 日常随笔\n')
    await fs.writeFile(path.join(notes,'十二月书单.md'),'# 十二月书单\n')
    await fs.writeFile(path.join(notes,'每周计划','周五复盘.md'),'# 周五复盘\n')
    const ws=new Workspace(path.join(temp,'settings.json'));await ws.add(notes)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1000,height:660}})
    page.setDefaultTimeout(4000)
    const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)})
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await ws[method](...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','open','list','mkdir','create','read','save','image','relocate','notePaths'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
      window.notes.dirty=()=>{}
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const tree=page.locator('#tree-files')
    const folder=tree.getByRole('button',{name:'每周计划',exact:true})
    const note=tree.getByRole('button',{name:'日常随笔.md',exact:true})
    const foldShape=folder.locator('[data-tree-icon=tree-folder]')
    const noteShape=note.locator('svg.file-icon')
    await foldShape.waitFor()
    await noteShape.waitFor()
    assert.equal(await foldShape.getAttribute('aria-hidden'),'true')
    assert.equal(await noteShape.getAttribute('aria-hidden'),'true')
    assert.equal(await noteShape.textContent(),'')
    assert.equal(await noteShape.evaluate(el=>getComputedStyle(el).width),'16px')
    const color=shape=>shape.evaluate(el=>getComputedStyle(el).stroke)
    const other=tree.getByRole('button',{name:'十二月书单.md',exact:true}).locator('svg.file-icon')
    assert.equal(await noteShape.locator('path').getAttribute('d'),await other.locator('path').getAttribute('d'))
    const idle=await color(noteShape)
    await folder.click()
    await folder.locator('[data-tree-icon=tree-folder-open]').waitFor()
    await tree.getByRole('button',{name:'周五复盘.md',exact:true}).waitFor()
    await folder.click()
    await foldShape.waitFor()
    await note.click()
    await page.locator('#editor h1').getByText('日常随笔',{exact:true}).waitFor()
    assert.equal(await note.getAttribute('aria-current'),'true')
    assert.notEqual(await color(noteShape),idle)
    await page.locator('#settings-open').click()
    await page.getByRole('button',{name:'手绘纸本',exact:true}).click()
    await page.getByRole('button',{name:'应用主题',exact:true}).click()
    const shape=locator=>locator.locator('path').first().evaluate(el=>getComputedStyle(el).d)
    assert.notEqual(await shape(foldShape),await shape(noteShape),'铅笔线稿下折叠文件夹和文档的渲染轮廓不同')
    if(process.env.TREE_ICONS_SCREENSHOT){
      await page.setViewportSize({width:1350,height:570})
      await folder.click()
      await folder.locator('[data-tree-icon=tree-folder-open]').waitFor()
      await page.locator('.sidebar').screenshot({path:process.env.TREE_ICONS_SCREENSHOT,animations:'disabled'})
    }
    await page.emulateMedia({forcedColors:'active'})
    assert.notEqual(await color(noteShape),'none')
    assert.notEqual(await folder.locator('svg[data-tree-icon]').last().evaluate(el=>getComputedStyle(el).stroke),'none')
    assert.deepEqual(errors,[])
    console.log('PASS: consistent document and folder icons, expanded/collapsed folders, file selection and forced-colors stroke.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
