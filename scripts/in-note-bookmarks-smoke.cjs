const {chromium}=require('playwright'),{createServer}=require('node:http'),{Workspace}=require('../src/workspace.cjs')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'in-note-bookmarks-'))
 const sample='# 第一章\n\n深夜读 **好书** 使人快乐。\n\n# 第二章\n\nThis plain line is another bookmark target.\n'
 await fs.writeFile(path.join(tmp,'手账.md'),sample)
 await fs.writeFile(path.join(tmp,'别的笔记.md'),'这篇没有书签。\n')
 const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(tmp)
 const dist=process.env.APP_DIST||path.join(__dirname,'../dist')
 let exported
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
      if(method==='exportDocument'){exported=args[2];return {ok:true,value:{name:'书签验收.html'}}}
      return {ok:true,value:await ws[method](...args)}
    }catch(e){return {ok:false,code:e.code,message:e.message}}
  })
  await page.addInitScript(()=>{window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument'].map(name=>[name,(...args)=>window.notesBridge(name,args)]))})
  await page.goto('http://127.0.0.1:'+server.address().port)
  const editor=page.locator('.ProseMirror'),file=page.locator('#tree-files').getByRole('button',{name:'手账.md',exact:true})
  const open=page.getByRole('button',{name:'文内书签',exact:true}),dialog=page.locator('#note-bookmarks-dialog')
  const add=async name=>{await open.click();await dialog.getByRole('textbox',{name:'书签名称'}).fill(name);await dialog.getByRole('button',{name:'添加书签'}).click();await dialog.getByText('已添加书签。').waitFor();await dialog.getByRole('button',{name:'关闭'}).click()}
  const jump=async name=>{await open.click();await dialog.getByRole('button',{name:'跳转到 '+name}).click();await dialog.waitFor({state:'hidden'})}
  await file.click()
  await editor.locator('strong').click()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  const before=await page.evaluate(()=>{const s=getSelection();return [s.anchorNode.textContent,s.anchorOffset]})
  await add('视觉正文书签')
  await editor.getByRole('heading',{name:'第一章'}).getByRole('button',{name:'折叠本节'}).click()
  await jump('视觉正文书签')
  assert.equal(await editor.locator('strong').isVisible(),true)
  assert.deepEqual(await page.evaluate(()=>{const s=getSelection();return [s.anchorNode.textContent,s.anchorOffset]}),before)
  await page.locator('#split').click()
  const source=page.locator('#source-pane .cm-content')
  await source.waitFor()
  await jump('视觉正文书签') // Rich text cannot be mapped to a Markdown column; return to visual mode.
  await editor.locator('strong').waitFor()
  assert.deepEqual(await page.evaluate(()=>{const s=getSelection();return [s.anchorNode.textContent,s.anchorOffset]}),before)
  await page.locator('#split').click()
  await source.getByText('This plain line is another bookmark target.').click()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  await add('原文正文书签')
  await page.locator('#visual').click()
  await jump('原文正文书签')
  assert.deepEqual(await page.evaluate(()=>{const s=getSelection();return [s.anchorNode.textContent,s.anchorOffset]}),['This plain line is another bookmark target.',1])
  await page.locator('#tree-files').getByRole('button',{name:'别的笔记.md',exact:true}).click()
  await open.click()
  await dialog.getByText('还没有书签。').waitFor()
  await dialog.getByRole('button',{name:'关闭'}).click()
  await page.reload()
  await file.click()
  await open.click()
  await dialog.getByRole('button',{name:'跳转到 视觉正文书签'}).waitFor()
  await dialog.getByRole('button',{name:'删除 原文正文书签'}).click()
  await dialog.getByRole('button',{name:'跳转到 原文正文书签'}).waitFor({state:'detached'})
  await dialog.getByRole('button',{name:'关闭'}).click()
  await page.getByRole('button',{name:'导出笔记',exact:true}).click()
  await page.getByRole('button',{name:/导出 HTML/}).click()
  await page.getByText('已导出 书签验收.html。',{exact:true}).waitFor()
  assert.doesNotMatch(exported,/视觉正文书签|原文正文书签|in-note-bookmark/)
  assert.equal(await fs.readFile(path.join(tmp,'手账.md'),'utf8'),sample)
  if(process.env.EVIDENCE_DIR){await open.click();await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'094-in-note-bookmarks.png')})}
  if(await dialog.isVisible())await dialog.getByRole('button',{name:'关闭'}).click()
  await editor.locator('strong').click()
  await page.keyboard.press('End')
  await page.keyboard.insertText('这里改了')
  await open.click()
  await dialog.getByRole('button',{name:'跳转到 视觉正文书签'}).click()
  await dialog.getByText('书签附近的内容已变化或不再唯一，未跳转。').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS: visual/split caret, fold reveal, cross-mode jump, stale warning, persistence, note isolation, deletion, unchanged Markdown and HTML export.')
 }finally{await browser?.close();if(server.listening)await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
