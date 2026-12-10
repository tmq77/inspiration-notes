const {chromium}=require('playwright')
const {createServer}=require('node:http')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')
const {appendNoteToFile}=require('../src/append-note.cjs')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-append-ui-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(temp,'项目');await fs.mkdir(path.join(root,'归档'),{recursive:true})
    const sourceFile=path.join(root,'草稿.md'),targetFile=path.join(root,'归档','本周 [A] #.md')
    const original='# 会议纪要\n\n今天确定了下一步范围。\n';await fs.writeFile(sourceFile,original)
    const targetText='# 周报\n\n保留原稿。\n';await fs.writeFile(targetFile,targetText)
    await fs.writeFile(path.join(root,'手动编辑.md'),'# 草稿测试\n\n磁盘内容\n')
    const workspace=new Workspace(path.join(temp,'projects.json'));await workspace.add(root)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1180,height:800},reducedMotion:'reduce'})
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(key,args)=>{
      try{return {ok:true,value:await (key==='appendNote'?appendNoteToFile(workspace,...args):workspace[key](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','appendNote'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const tree=page.locator('#tree-files'),row=name=>tree.locator('[title="'+name+'"]')
    const pm=page.locator('.ProseMirror'),dlg=page.getByRole('dialog',{name:'追加到笔记'})
    const choose=async()=>{await dlg.getByRole('button',{name:'归档/本周 [A] #.md'}).click();await dlg.getByRole('button',{name:'追加',exact:true}).click()}
    const appendAction=()=>page.getByRole('menuitem',{name:'追加到笔记…'}).click()
    const select=async text=>{
      const paragraph=pm.getByText(text,{exact:true})
      await paragraph.click()
      await paragraph.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r)})
      await page.waitForFunction(t=>getSelection()?.toString()===t,text)
    }
    await row('草稿.md').click();await select('今天确定了下一步范围。')
    await page.keyboard.press('Shift+F10');await appendAction()
    await choose();await dlg.waitFor({state:'hidden'})
    assert.equal(await fs.readFile(sourceFile,'utf8'),original)
    const after=await fs.readFile(targetFile,'utf8')
    assert.ok(after.startsWith(targetText));assert.match(after,/摘自：\[草稿\]/);assert.match(after,/今天确定了下一步范围。/)
    assert.equal(await page.locator('#doc-name').textContent(),'草稿.md')
    await row('手动编辑.md').click();await pm.getByText('磁盘内容',{exact:true}).click()
    await page.keyboard.press('End');await page.keyboard.insertText('本地草稿')
    await row('草稿.md').click();await select('今天确定了下一步范围。')
    await page.keyboard.press('Shift+F10');await appendAction()
    await dlg.getByRole('button',{name:'手动编辑.md',exact:true}).click()
    await dlg.getByRole('button',{name:'追加',exact:true}).click()
    await dlg.getByRole('status').getByText(/未保存改动/).waitFor()
    assert.doesNotMatch(await fs.readFile(path.join(root,'手动编辑.md'),'utf8'),/本地草稿|摘自/)
    await dlg.getByRole('button',{name:'取消'}).click()
    await row('归档').click()
    const fileRow=row('归档/本周 [A] #.md')
    const dest=pm.getByText('今天确定了下一步范围。',{exact:true})
    await fileRow.dragTo(dest,{targetPosition:{x:36,y:8}})
    await pm.getByRole('link',{name:'本周 [A] #',exact:true}).waitFor()
    await page.keyboard.press('Control+z')
    await pm.getByRole('link',{name:'本周 [A] #',exact:true}).waitFor({state:'detached'})
    await page.locator('#split').click()
    const cm=page.locator('.cm-line').getByText('今天确定了下一步范围。',{exact:true})
    await fileRow.dragTo(cm,{targetPosition:{x:45,y:8}})
    const link=page.locator('#preview').getByRole('link',{name:'本周 [A] #',exact:true})
    await link.waitFor();await link.click()
    await page.locator('#doc-name').getByText('本周 [A] #.md',{exact:true}).waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS: appends source-attributed excerpt, blocks dirty target, real tree drag in both editor modes and correct local destination.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1})
