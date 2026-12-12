const {showNoteTools,showEditorModes}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-code-lines-'))
  const root=path.join(tmp,'project')
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await fs.mkdir(root)
    const file=path.join(root,'Example.md')
    const original='# Code walkthrough\n\nHere is an example.\n\n```javascript\nconst first = 42;\nconst important = "<match>";\nconsole.log(important);\n```\n\n---\n\n```\nplain text\nsecond plain line\n```\n'
    await fs.writeFile(file,original)
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1280,height:840},reducedMotion:'reduce'})
    page.setDefaultTimeout(7000)
    const errors=[],handlers=new Map()
    let printColor
    page.on('pageerror',e=>errors.push(e.message))
    registerExportActions((name,fn)=>handlers.set(name,fn),{
      choose:async options=>path.join(tmp,'code-lines.'+options.filters[0].extensions[0]),
      printPdf:async document=>{
        const printer=await browser.newPage()
        try{
          await printer.emulateMedia({media:'print'})
          await printer.setContent(document,{waitUntil:'load'})
          printColor=await printer.locator('pre > code').first().locator('.code-line-highlighted').first().evaluate(el=>getComputedStyle(el).borderInlineStartWidth)
          return await printer.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
        }finally{await printer.close()}
      }
    })
    await page.exposeFunction('notesCodeSmoke',async(method,args)=>{
      try{return {ok:true,value:await (handlers.has(method)?handlers.get(method)(...args):ws[method](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','exportDocument'].map(key=>[key,(...args)=>window.notesCodeSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(label,parent=page)=>parent.getByRole('button',{name:label,exact:true})
    await button('Example.md',page.locator('#tree-files')).click()
    const visual=page.locator('#editor .milkdown-code-block')
    const second=button('高亮代码第 2 行',visual.first())
    await second.click()
    await visual.first().locator('.cm-line.code-line-highlighted').waitFor()
    assert.equal(await visual.first().locator('.cm-line.code-line-highlighted').textContent(),'const important = "<match>";')
    assert.equal(await fs.readFile(file,'utf8'),original)
    await visual.first().locator('.cm-content').focus()
    await page.keyboard.press('Control+z')
    await visual.first().locator('.cm-line.code-line-highlighted').waitFor({state:'detached'})
    await page.keyboard.press('Control+y')
    await visual.first().locator('.cm-line.code-line-highlighted').waitFor()
    await page.locator('#split').click()
    const source=page.locator('#source-pane')
    const output=page.locator('#preview pre > code').first()
    assert.equal(await output.locator('.code-line-highlighted').textContent(),'const important = "<match>";\n')
    const one=button('高亮代码第 1 行',source).first()
    await one.focus()
    await page.keyboard.press('Space')
    await page.waitForFunction(()=>document.querySelectorAll('#preview pre:first-of-type .code-line-highlighted').length===2)
    const evidence=process.env.EVIDENCE_DIR
    if(evidence){
      await fs.mkdir(evidence,{recursive:true})
      await page.screenshot({path:path.join(evidence,'096-code-lines.png'),animations:'disabled'})
    }
    await showNoteTools(page);await button('保存').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    assert.equal(await fs.readFile(file,'utf8'),original.replace('```javascript','```javascript inspiration-lines=1-2'))
    await showNoteTools(page);await button('导出笔记').click()
    await page.getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText(/已导出 code-lines.html/).waitFor()
    const html=await fs.readFile(path.join(tmp,'code-lines.html'),'utf8')
    assert.equal((html.match(/class="notes-code-line code-line-highlighted"/g)||[]).length,2)
    assert.match(html,/language-javascript/)
    assert.match(html,/&lt;match&gt;/)
    await showNoteTools(page);await button('导出笔记').click()
    await page.getByRole('button',{name:/导出 PDF/}).click()
    await page.getByText(/已导出 code-lines.pdf/).waitFor()
    const pdf=path.join(tmp,'code-lines.pdf')
    assert.equal(printColor,'2px')
    assert.match(execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}),/const important = "<match>";/)
    // Clean marker from an unspecified-language fence, and preserve the other block.
    const plainTwo=button('高亮代码第 2 行',source).last()
    await plainTwo.click()
    await page.waitForFunction(()=>document.querySelectorAll('#preview pre')[1]?.textContent.includes('plain text')&&document.querySelectorAll('#preview pre')[1]?.querySelectorAll('.code-line-highlighted').length===1)
    await showEditorModes(page);await page.locator('#visual').click()
    const plainVisual=visual.nth(1).locator('.cm-line.code-line-highlighted')
    await plainVisual.waitFor()
    assert.equal(await plainVisual.textContent(),'second plain line')
    await visual.nth(1).locator('.cm-content').click()
    await showNoteTools(page);await button('段落').click()
    await page.getByRole('menuitem',{name:'更改代码语言…',exact:true}).click()
    const language=page.getByRole('dialog',{name:'更改代码语言'})
    await language.getByLabel('语言标识').fill('txt')
    await button('应用语言',language).click()
    assert.equal(await plainVisual.textContent(),'second plain line')
    await page.locator('#split').click()
    await source.locator('.cm-content').getByText('second plain line',{exact:true}).click()
    await showNoteTools(page);await button('段落').click()
    await page.getByRole('menuitem',{name:'高亮代码行…',exact:true}).click()
    const chooser=page.getByRole('dialog',{name:'高亮代码行'})
    const range=chooser.getByLabel('行号或范围')
    assert.equal(await range.inputValue(),'2')
    await range.fill('7')
    await button('应用高亮',chooser).click()
    await chooser.getByText(/请输入有效行号/).waitFor()
    await range.fill('')
    await button('应用高亮',chooser).click()
    await page.waitForFunction(()=>document.querySelectorAll('#preview pre')[1]?.querySelectorAll('.code-line-highlighted').length===0)
    assert.deepEqual(errors,[])
    console.log('code line highlights UI smoke OK')
  }finally{
    await browser?.close()
    await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
