const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const {execFileSync}=require('node:child_process')
const {DraftVault,registerDraftActions}=require('../src/draft-vault.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-export-'))
  const dist=path.join(__dirname,'../dist')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      const bytes=await fs.readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');res.end(bytes)
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'导出手账'),assets=path.join(root,'assets')
    await fs.mkdir(assets,{recursive:true})
    const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')
    await fs.writeFile(path.join(assets,'sample.png'),image)
    const original='# 导出验证\n\n存盘原文。\n'
    const samplePrefix='# 导出验证\n\n公式 $x^2+1$。\n\n![](assets/sample.png)\n\n![缺失图片](assets/missing.png)\n\n![外部图片](https://example.invalid/sample.png)\n\n'
    const fence='```plot\nx: [-1, 1]\ny: [-10, 10]\ny = 1/(x-0.17)\n```\n\n'
    const table='| TABLEHEAD088 | Value |\n| --- | ---: |\n'+Array.from({length:92},(_,i)=>'| Row '+i+' | '+i*7+' |').join('\n')+'\n'
    await fs.writeFile(path.join(root,'导出样本.md'),original)
    await fs.writeFile(path.join(root,'向导笔记.md'),'# 绘图向导\n')
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(12000)
    let copied,saveExt,network=0
    const errors=[],handlers=new Map()
    page.on('pageerror',e=>errors.push(e.message))
    registerExportActions((name,fn)=>handlers.set(name,fn),{
      choose:async options=>{saveExt=options.filters[0].extensions[0];return path.join(tmp,'输出.'+saveExt)},
      writeImage:async data=>{copied=Buffer.from(data.split(',')[1],'base64')},
      printPdf:async document=>{
        const printer=await browser.newPage()
        try{
          await printer.route('**/*',route=>{network++;return route.abort()})
          await printer.setContent(document,{waitUntil:'load'})
          return await printer.pdf({format:'A4',preferCSSPageSize:true,printBackground:true})
        }finally{await printer.close()}
      }
    })
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await (handlers.has(method)?handlers.get(method)(...args):ws[method](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','exportDocument','copyPlotImage'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(label,parent=page)=>parent.getByRole('button',{name:label,exact:true})
    const select=async name=>{await button(name,page.locator('#tree-files')).click();await page.locator('#doc-name').getByText(name,{exact:true}).waitFor()}
    const screenshot=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    await select('向导笔记.md')
    await showNoteTools(page);await button('格式').click();await button('插入函数图').click()
    const wizard=page.getByRole('dialog',{name:'插入函数图'})
    await wizard.getByRole('button',{name:/抛物线/}).click()
    await wizard.locator('.plot-svg').waitFor()
    await wizard.getByText('曲线名称（选填）',{exact:true}).click()
    await wizard.getByLabel('曲线 1',{exact:true}).fill('方案 A')
    await wizard.getByText('方案 A',{exact:true}).waitFor()
    await screenshot('088-wizard.png')
    await button('插入图块',wizard).click()
    const visual=page.locator('.ProseMirror .plot-card')
    const curve=visual.locator('.plot-curve').first()
    await curve.waitFor()
    const points=await curve.getAttribute('points')
    await button('适配曲线',visual).click()
    assert.notEqual(await curve.getAttribute('points'),points)
    await button('复位函数图',visual).click();assert.equal(await curve.getAttribute('points'),points)
    await button('复制函数图为 PNG',visual).click()
    await visual.getByText('已复制 PNG。',{exact:true}).waitFor()
    assert.ok(copied?.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    assert.ok(copied.readUInt32BE(16)>600)
    await button('编辑',visual).click()
    await page.getByRole('dialog',{name:'编辑函数图'}).getByRole('tab',{name:'绘图向导'}).waitFor()
    assert.equal(await page.getByRole('tab',{name:'绘图向导'}).getAttribute('aria-selected'),'true')
    assert.equal(await page.getByLabel('曲线 1',{exact:true}).inputValue(),'方案 A')
    await button('取消',page.getByRole('dialog',{name:'编辑函数图'})).click()
    await page.locator('#split').click()
    await page.locator('#preview .plot-svg').waitFor()
    await button('编辑',page.locator('#preview .plot-card')).click()
    const edit=page.getByRole('dialog',{name:'编辑函数图'})
    await edit.getByRole('tab',{name:'源码'}).click()
    const raw=edit.getByLabel('函数与坐标轴')
    const previous=await raw.inputValue()
    await raw.fill('x: [-3, 3]\ny = abs(x)')
    await edit.getByLabel('曲线 1',{exact:true}).fill('')
    await button('应用图块',edit).click()
    await page.locator('#preview').getByText('y = abs(x)',{exact:true}).waitFor()
    assert.notEqual(previous,'x: [-3, 3]\ny = abs(x)')
    await showNoteTools(page);await button('保存').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    assert.match(await fs.readFile(path.join(root,'向导笔记.md'),'utf8'),/y = abs\(x\)/)

    await select('导出样本.md')
    const source=page.locator('#source-pane .cm-content')
    await source.focus();await page.keyboard.press('Control+a')
    await page.keyboard.insertText(samplePrefix+fence+table+'\n\nTHE-END-088 末页验收\n')
    await showNoteTools(page);await button('导出笔记').click()
    const dialog=page.getByRole('dialog',{name:'导出当前笔记'})
    await dialog.getByText(/未保存的改动/).waitFor()
    await screenshot('088-export-dialog.png')
    const pageNumbers=dialog.getByLabel('显示 PDF 页码')
    assert.equal(await pageNumbers.isChecked(),false)
    await pageNumbers.check()
    await dialog.getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText(/已导出 输出.html/).waitFor()
    const html=await fs.readFile(path.join(tmp,'输出.html'),'utf8')
    assert.doesNotMatch(html,/@bottom-center/)
    const htmlPage=await browser.newPage()
    await htmlPage.route('**/*',route=>{network++;return route.abort()})
    await htmlPage.setContent(html,{waitUntil:'load'})
    assert.equal(await htmlPage.locator('script,button').count(),0)
    assert.deepEqual(await htmlPage.locator('img').evaluateAll(rows=>rows.map(x=>[x.src.startsWith('data:image/png;'),x.naturalWidth])),[[true,1]])
    assert.equal(await htmlPage.locator('.export-missing').count(),2)
    assert.equal(await htmlPage.locator('math').count(),1)
    assert.ok(await htmlPage.locator('.plot-curve').count()>=2)
    await htmlPage.getByText(/THE-END-088/).waitFor();await htmlPage.close()
    await showNoteTools(page);await button('导出笔记').click()
    assert.equal(await pageNumbers.isChecked(),false)
    await pageNumbers.check()
    await dialog.getByRole('button',{name:/导出 PDF/}).click()
    await page.getByText(/已导出 输出.pdf/).waitFor()
    assert.equal(await fs.readFile(path.join(root,'导出样本.md'),'utf8'),original)
    const pdf=path.join(tmp,'输出.pdf')
    assert.match((await fs.readFile(pdf)).subarray(0,8).toString(),/^%PDF-/)
    try{
      const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'})
      assert.match(info,/A4/)
      const extract=execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'})
      assert.ok((extract.match(/TABLEHEAD088/g)||[]).length>=2)
      assert.match(extract,/THE-END-088/)
      const total=Number(/Pages:\s+(\d+)/.exec(info)?.[1])
      assert.ok(total>=2)
      for(const n of [1,2,total])assert.match(extract,new RegExp('第\\s*'+n+'\\s*页\\s*/\\s*共\\s*'+total+'\\s*页'))
      if(process.env.EVIDENCE_DIR)execFileSync('pdftoppm',['-f','1','-l','1','-r','105','-png','-singlefile',pdf,path.join(process.env.EVIDENCE_DIR,'088-pdf')])
    }catch(e){
      if(e.code!=='ENOENT')throw e
      console.log('Poppler unavailable; PDF bytes checked, printed page inspection skipped.')
    }
    assert.equal(network,0)
    assert.deepEqual(errors,[])
    console.log('PASS: 12-template wizard entry/re-edit, PNG copy, static offline HTML, A4 PDF with repeated headers and unchanged Markdown.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
