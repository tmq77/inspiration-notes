const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerCitationActions}=require('../src/citations-ipc.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-citation-smoke-'))
  const dist=path.resolve(process.env.DIST_PATH||path.join(__dirname,'../dist'))
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'}
  const server=createServer(async(req,res)=>{
    const target=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!target.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{const data=await fs.readFile(target);res.setHeader('Content-Type',mime[path.extname(target)]||'application/octet-stream');res.end(data)}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(tmp,'项目'),pick=path.join(tmp,'manual.bib')
    await fs.mkdir(root)
    const note=path.join(root,'研究.md')
    await fs.writeFile(note,'# 研究\n\n正文。\n')
    await fs.writeFile(pick,'@book{hopper52, title={Computer Notes}, author={Grace Hopper}, year={1952}}\n')
    const workspace=new Workspace(path.join(tmp,'app','projects.json'))
    await workspace.add(root)
    const handlers=new Map()
    registerCitationActions((name,handler)=>handlers.set(name,handler),{workspace,pickBib:async()=>pick})
    registerExportActions((name,handler)=>handlers.set(name,handler),{
      choose:async options=>path.join(tmp,'学术导出.'+options.filters[0].extensions[0]),
      writeImage:async()=>{},
      printPdf:async text=>{
        const printPage=await browser.newPage()
        try{await printPage.route('**/*',route=>route.abort());await printPage.setContent(text);return await printPage.pdf({format:'A4',printBackground:true})}
        finally{await printPage.close()}
      }
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'reduce'})
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('invokeSmoke',async(name,args)=>{
      try{return {ok:true,value:await (handlers.has(name)?handlers.get(name)(...args):workspace[name](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{window.notes=Object.fromEntries(['projects','list','create','read','save','image','notePaths','citationList','citationAdd','citationImport','citationUpdate','exportDocument'].map(name=>[name,(...args)=>window.invokeSmoke(name,args)]))})
    const button=(label,root=page)=>root.getByRole('button',{name:label,exact:true})
    const preview=page.locator('#preview')
    const dialog=page.getByRole('dialog',{name:'学术引用',exact:true})
    const source=page.locator('#source-pane .cm-content')
    const citeMenu=async()=>{
      await showNoteTools(page);await button('段落').click()
      await page.getByRole('menuitem',{name:/插入.*引用|学术引用/}).click()
      await dialog.waitFor()
    }
    await page.goto('http://127.0.0.1:'+server.address().port)
    await button('研究.md',page.locator('#tree-files')).click()
    await page.locator('#split').click()
    await source.waitFor()
    await source.locator('.cm-line').getByText('正文。',{exact:true}).click()
    await page.keyboard.press('End')
    await citeMenu()
    await button('手动录入',dialog).click()
    await dialog.getByLabel('引用键').fill('paper25')
    await dialog.getByLabel('作者').fill('陶敏麒')
    await dialog.getByLabel('标题').fill('纸页笔记')
    await dialog.getByLabel('年份').fill('2025')
    await button('保存条目',dialog).click()
    await dialog.getByRole('status').getByText('条目已保存到项目文献库。',{exact:true}).waitFor()
    await button('导入 BibTeX',dialog).click()
    await dialog.getByRole('status').getByText('导入 1 条。',{exact:true}).waitFor()
    await dialog.getByRole('searchbox').fill('陶 2025')
    await button('编辑参考文献 paper25',dialog).click()
    assert.equal(await dialog.getByLabel('引用键').evaluate(e=>e.readOnly),true)
    await dialog.getByLabel('标题',{exact:true}).fill('纸页笔记修订')
    await dialog.getByLabel('刊名',{exact:true}).fill('灵感期刊')
    await dialog.getByLabel('卷',{exact:true}).fill('8')
    await dialog.getByLabel('期',{exact:true}).fill('2')
    await dialog.getByLabel('页码',{exact:true}).fill('101--109')
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'091-citation-edit.png'),animations:'disabled'})
    await button('保存修改',dialog).click()
    await dialog.getByRole('status').getByText('参考文献已更新，引用键未修改。',{exact:true}).waitFor()
    assert.equal(await dialog.getByRole('button',{name:/插入引用/}).count(),1)
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'090-citation-picker.png'),animations:'disabled'})
    await button('插入引用 paper25',dialog).click()
    await dialog.waitFor({state:'hidden'})
    await preview.locator('.note-citation').getByRole('link',{name:'1',exact:true}).waitFor()
    await preview.locator('li#note-ref-paper25').getByText('陶敏麒 · 纸页笔记修订 · 灵感期刊 · 2025 · 8(2) · 101–109',{exact:true}).waitFor()
    // Use the source editor to add a repeated citation, foreign key, and code.
    await source.locator('.cm-line').getByText(/正文。/).click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 重复 [@paper25]，另见 [@hopper52]，未知 [@nope]，代码 '+String.fromCharCode(96)+'[@kept]'+String.fromCharCode(96)+'。')
    await preview.locator('.note-cite-missing').getByText('@nope',{exact:true}).waitFor()
    assert.deepEqual(await preview.locator('.note-citation a').allTextContents(),['1','1','2'])
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'090-citations.png'),animations:'disabled'})
    await showNoteTools(page);await button('保存').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const saved=await fs.readFile(note,'utf8')
    assert.match(saved,/\[@paper25\]/)
    assert.match(await fs.readFile(path.join(root,'.inspiration','references.bib'),'utf8'),/@book\{hopper52,/)
    for(const format of ['HTML','PDF']){
      await showNoteTools(page);await button('导出笔记').click()
      await page.getByRole('button',{name:new RegExp('导出 '+format)}).click()
      await page.getByText(new RegExp('已导出 学术导出\\.'+format.toLowerCase())).waitFor()
      const target=path.join(tmp,'学术导出.'+format.toLowerCase())
      const output=format==='PDF'?execFileSync('pdftotext',[target,'-'],{encoding:'utf8'}):await fs.readFile(target,'utf8')
      assert.match(output,/Grace Hopper.*Computer Notes/)
      assert.match(output,/参考文献/)
      assert.match(output,/8\(2\)/)
      assert.match(output,/101–109/)
    }
    assert.deepEqual(errors,[])
    console.log('PASS: project bibliographies, manual entry, BibTeX import, numbered references in preview and HTML/PDF.')
  }finally{
    await browser?.close()
    await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
