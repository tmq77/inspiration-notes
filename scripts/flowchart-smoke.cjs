const {showNoteTools}=require('./note-tools-test.cjs')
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
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-export-'))
  const dist=process.env.FLOWCHART_DIST||path.join(__dirname,'../dist')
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
    const root=path.join(tmp,'导出手账')
    await fs.mkdir(root)
    await fs.writeFile(path.join(root,'导出样本.md'),'# 不支持配置\n\n```mermaid\nflowchart TD\nA --> B\nclick A https://example.invalid\n```\n')
    await fs.writeFile(path.join(root,'向导笔记.md'),'# 绘图向导\n')
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(12000)
    let saveExt,network=0
    const errors=[],handlers=new Map()
    page.on('pageerror',e=>errors.push(e.message))
    registerExportActions((name,fn)=>handlers.set(name,fn),{
      choose:async options=>{saveExt=options.filters[0].extensions[0];return path.join(tmp,'输出.'+saveExt)},
      writeImage:async()=>{},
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
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','exportDocument'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(label,parent=page)=>parent.getByRole('button',{name:label,exact:true})
    const select=async name=>{await button(name,page.locator('#tree-files')).click();await page.locator('#doc-name').getByText(name,{exact:true}).waitFor()}
    const screenshot=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    await select('向导笔记.md')
    await showNoteTools(page);await button('格式').click()
    await button('插入流程图').click()
    const wizard=page.getByRole('dialog',{name:'插入流程图'})
    await button('判断分支',wizard).click()
    await wizard.getByRole('textbox',{name:'节点 2 名称'}).fill('初审 FLOW92')
    const preview=wizard.locator('.flowchart-svg')
    await preview.getByText('初审 FLOW92').waitFor()
    await wizard.getByRole('textbox',{name:'连线 2 标签'}).fill('同意')
    await preview.getByText('同意',{exact:true}).waitFor()
    await screenshot('092-flowchart.png')
    await button('插入流程图',wizard).click()
    await wizard.waitFor({state:'hidden'})
    const visual=page.locator('.ProseMirror .flowchart-svg')
    await visual.getByText('初审 FLOW92').waitFor()
    await button('编辑流程图源码').click()
    await page.locator('.milkdown-code-block.flowchart-editing .cm-content').waitFor()
    await button('收起流程图源码').click()
    await page.locator('#split').click()
    await page.locator('#preview .flowchart-svg').getByText('初审 FLOW92').waitFor()
    await showNoteTools(page);await button('保存').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const persisted=await fs.readFile(path.join(root,'向导笔记.md'),'utf8')
    assert.match(persisted,/```mermaid\nflowchart TB/)
    assert.match(persisted,/B\{"初审 FLOW92"\}/)
    const dialog=page.getByRole('dialog',{name:'导出当前笔记'})
    await showNoteTools(page);await button('导出笔记').click()
    await dialog.getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText(/已导出 输出.html/).waitFor()
    const html=await fs.readFile(path.join(tmp,'输出.html'),'utf8')
    assert.match(html,/<svg class="flowchart-svg"/)
    assert.match(html,/初审 FLOW92/)
    assert.doesNotMatch(html,/<button|<script/)
    await showNoteTools(page);await button('导出笔记').click()
    await dialog.getByRole('button',{name:/导出 PDF/}).click()
    await page.getByText(/已导出 输出.pdf/).waitFor()
    const pdf=path.join(tmp,'输出.pdf')
    try{assert.match(execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'}),/FLOW92/)}
    catch(e){if(e.code!=='ENOENT')throw e}
    await select('导出样本.md')
    await page.locator('#preview .flowchart-raw').getByText(/click A/).waitFor()
    assert.equal(await page.locator('#preview svg.flowchart-svg').count(),0)
    assert.equal(await page.locator('#preview a').count(),0)
    assert.equal(network,0)
    assert.deepEqual(errors,[])
    console.log('PASS: editable flowchart wizard, stored Mermaid, both editor renderings, inert fallback and static offline HTML/PDF.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
