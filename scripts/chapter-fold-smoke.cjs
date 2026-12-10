const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright'),{createServer}=require('node:http'),{Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'chapter-fold-'))
 const sample='# 第一章\n\n这段会折叠。\n\n## 细节\n\n查找命中只在这里。\n\n# 第二章\n\n可见正文。\n'
 await fs.writeFile(path.join(tmp,'手账.md'),sample)
 const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(tmp)
 const dist=process.env.APP_DIST||path.join(__dirname,'../dist')
 let out
 const server=createServer(async(req,res)=>{
   const abs=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!abs.startsWith(dist+path.sep)){res.writeHead(404).end();return}
   try{const types={'.html':'text/html','.css':'text/css','.js':'text/javascript'};res.setHeader('Content-Type',types[path.extname(abs)]||'application/octet-stream');res.end(await fs.readFile(abs))}catch{res.writeHead(404).end()}
 })
 let browser
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
  const page=await browser.newPage({viewport:{width:1240,height:820}})
  const errors=[];page.on('pageerror',error=>errors.push(error.message))
  await page.exposeFunction('notesBridge',async(method,args)=>{
    try{
      if(method==='exportDocument'){out=args[2];return {ok:true,value:{name:'折叠验收.html'}}}
      return {ok:true,value:await ws[method](...args)}
    }catch(e){return {ok:false,code:e.code,message:e.message}}
  })
  await page.addInitScript(()=>{window.notes=Object.fromEntries(['projects','list','read','save','image','exportDocument','notePaths'].map(name=>[name,(...args)=>window.notesBridge(name,args)]))})
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.locator('#tree-files').getByRole('button',{name:'手账.md',exact:true}).click()
  const editor=page.locator('.ProseMirror'), first=editor.getByRole('heading',{name:'第一章'})
  const toggle=first.getByRole('button',{name:'折叠本节'})
  await toggle.waitFor()
  assert.equal(await toggle.locator('svg[aria-hidden="true"]').count(),1)
  const glyphBefore=await toggle.locator('svg').evaluate(el=>getComputedStyle(el).transform)
  assert.equal(await toggle.evaluate(el=>getComputedStyle(el).position),'absolute')
  await toggle.click()
  const collapsed=first.getByRole('button',{name:'展开本节'})
  assert.notEqual(await collapsed.locator('svg').evaluate(el=>getComputedStyle(el).transform),glyphBefore)
  assert.equal(await editor.getByText('这段会折叠。').isVisible(),false)
  assert.equal(await editor.getByText('可见正文。').isVisible(),true)
  assert.equal(await first.getByRole('button',{name:'展开本节'}).getAttribute('aria-expanded'),'false')
  if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'093-chapter-fold-polish.png')})
  await page.locator('#outline-toggle').click()
  await page.locator('#outline-list').getByRole('button',{name:'细节',exact:true}).click()
  await editor.getByText('这段会折叠。').waitFor({state:'visible'})
  await first.getByRole('button',{name:'折叠本节'}).click()
  await page.keyboard.press('Control+f')
  await page.locator('#find-query').fill('查找命中')
  await editor.getByText('查找命中只在这里。').waitFor({state:'visible'})
  await page.locator('#find-close').click()
  await page.locator('#split').click()
  const preview=page.locator('#preview')
  const previewToggle=preview.getByRole('heading',{name:'第一章'}).getByRole('button',{name:'折叠本节'})
  await previewToggle.waitFor()
  assert.equal(await previewToggle.locator('svg').count(),1)
  await previewToggle.click()
  assert.equal(await preview.getByText('查找命中只在这里。').isVisible(),false)
  assert.equal(await page.locator('.cm-content').getByText('查找命中只在这里。').isVisible(),true)
  await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
  await page.getByRole('button',{name:/导出 HTML/}).click()
  await page.getByText('已导出 折叠验收.html。',{exact:true}).waitFor()
  assert.match(out,/查找命中只在这里/)
  assert.doesNotMatch(out,/chapter-fold-toggle|chapter-fold-hidden/)
  assert.equal(await fs.readFile(path.join(tmp,'手账.md'),'utf8'),sample)
  assert.deepEqual(errors,[])
  console.log('PASS: visual and preview section folds, outline and find reveal, immutable Markdown and complete HTML export.')
 }finally{await browser?.close();if(server.listening)await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
