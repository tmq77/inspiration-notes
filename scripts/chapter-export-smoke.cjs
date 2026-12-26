const {showEditorModes,showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')
const {registerCitationActions}=require('../src/citations-ipc.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-chapter-'))
  const dist=process.env.INSPIRATION_DIST||path.join(__dirname,'../dist'),root=path.join(tmp,'手账')
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{
      const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript'}
      res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await fs.mkdir(path.join(root,'.inspiration'),{recursive:true})
    await fs.mkdir(path.join(root,'assets'))
    await fs.writeFile(path.join(root,'assets','receipt.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64'))
    const original=`---
title: OMIT_METADATA
---

# Report

## Review
OMIT_FIRST

[^other]

<a id="section-aabbcc"></a>

## Review

KEEP_SECOND [^used] [specification][spec] [跳到证据](#evidence) [去之前一节](#review)

[TOC]

[引用正文](./Source.md#section-aabbdd "inspiration:include")

### Evidence

KEEP_EVIDENCE

![Receipts](assets/receipt.png)

## Next
OMIT_NEXT

[^used]: KEEP_FOOTNOTE [@used]

[^other]: OMIT_FOOTNOTE [@other]

[spec]: https://example.test/spec
`
    const source='# Source\n\n<a id="section-aabbdd"></a>\n\n## Reference\n\nKEEP_SAVED_SOURCE\n'
    await fs.writeFile(path.join(root,'Report.md'),original)
    await fs.writeFile(path.join(root,'Source.md'),source)
    await fs.writeFile(path.join(root,'Simple.md'),'# Alpha\n\n## Beta\n\n# Gamma\n')
    const styled='# 晨间手记\n\n把今天的颜色留在纸上。\n\n> 河岸边的风。\n\n| 时间 | 天气 |\n| --- | --- |\n| 上午 | 晴 |\n\n# 不分享\n\nOMIT_PRIVATE\n'
    await fs.writeFile(path.join(root,'手记.md'),styled)
    await fs.writeFile(path.join(root,'.inspiration','references.bib'),'@book{used, title={KEEP_CITATION}}\n@book{other, title={OMIT_CITATION}}\n')
    if(process.env.EVIDENCE_DIR)await fs.writeFile(path.join(root,'项目复盘.md'),`# 山野图书馆 · 六月复盘

从初次开放到周末共读，一起回顾这个月的变化。

## 项目概况

六月开放六次，新增志愿者八位，每场都留了交流时间。

## 阶段结论

- 保留周末共读，让家长和孩子一起选书。
- 下月试行一小时安静阅读，活动后收集意见。

### 下次行动

| 任务 | 负责人 | 截止 |
| --- | --- | --- |
| 补齐借阅指引 | 林舟 | 周三 |
| 整理书单 | 小满 | 周五 |

## 内部讨论

合作细节留在项目笔记里，暂不随结论分享。
`)
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const handlers=new Map(),register=(name,fn)=>handlers.set(name,fn)
    registerExportActions(register,{choose:async o=>path.join(tmp,'Chapter.'+o.filters[0].extensions[0]),writeImage:async()=>{},
      printPdf:async html=>{const pg=await browser.newPage();try{await pg.setContent(html);return await pg.pdf({format:'A4',preferCSSPageSize:true})}finally{await pg.close()}}})
    registerCitationActions(register,{workspace:ws,pickBibtex:async()=>null})
    const page=await browser.newPage({viewport:{width:1350,height:850},reducedMotion:'reduce'})
    page.setDefaultTimeout(5500)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('testCall',async(method,args)=>{
      try{return {ok:true,value:await (handlers.has(method)?handlers.get(method)(...args):ws[method](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument','citationList'].map(k=>[k,(...args)=>window.testCall(k,args)]))})
    await page.goto('http://127.0.0.1:'+server.address().port)
    const open=async n=>page.locator('#tree-files').getByRole('button',{name:n,exact:true}).click()
    const b=(n,scope=page)=>scope.getByRole('button',{name:n,exact:true})
    const shot=async filename=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,filename),animations:'disabled'})}
    await open('Source.md')
    await page.locator('#split').click()
    const sourceEditor=page.locator('#source-pane .cm-content')
    await sourceEditor.focus()
    await page.keyboard.press('Control+End')
    await page.keyboard.insertText('\n\nOMIT_DRAFT_SOURCE')
    await sourceEditor.getByText('OMIT_DRAFT_SOURCE',{exact:true}).waitFor()
    await open('Report.md')
    await page.locator('#preview').getByText('KEEP_EVIDENCE',{exact:true}).waitFor()
    await page.locator('#outline-toggle').click()
    const second=page.locator('#outline-list').getByRole('button',{name:'Review',exact:true}).nth(1)
    await second.click({button:'right'})
    await page.getByText('导出此章节…',{exact:true}).click()
    const dlg=page.locator('#export-dialog')
    await dlg.waitFor()
    assert.match(await dlg.innerText(),/Review/)
    await page.locator('#export-number-headings').check()
    await shot('096-chapter-export.png')
    await dlg.getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText(/已导出 Chapter.html/).waitFor()
    const html=await fs.readFile(path.join(tmp,'Chapter.html'),'utf8')
    for(const marker of ['KEEP_SECOND','KEEP_EVIDENCE','KEEP_SAVED_SOURCE','KEEP_FOOTNOTE','KEEP_CITATION'])assert.ok(html.includes(marker),marker)
    assert.doesNotMatch(html,/OMIT_[A-Z]+/)
    assert.match(html,/id="section-aabbcc"/)
    assert.match(html,/id="note-heading-review-2"[^>]+data-note-heading-number="1"/)
    assert.match(html,/href="#note-heading-evidence"/)
    assert.doesNotMatch(html,/href="#review"/)
    assert.match(html,/章节外链接/)
    assert.match(html,/src="data:image\/png;base64,/)
    assert.doesNotMatch(html,/<article[^>]*>\s*<h1[^>]*>Review<\/h1>/)
    await second.focus()
    await page.keyboard.press('Shift+F10')
    await page.getByText('导出此章节…',{exact:true}).click()
    await page.locator('#export-number-headings').check()
    await dlg.getByRole('button',{name:/导出 PDF/}).click()
    await page.getByText(/已导出 Chapter.pdf/).waitFor()
    const extracted=execFileSync('pdftotext',[path.join(tmp,'Chapter.pdf'),'-'],{encoding:'utf8'})
    for(const marker of ['KEEP_SECOND','KEEP_EVIDENCE','KEEP_SAVED_SOURCE','KEEP_FOOTNOTE','KEEP_CITATION'])assert.ok(extracted.includes(marker),marker)
    assert.doesNotMatch(extracted,/OMIT_[A-Z]+/)
    assert.match(extracted,/1\s+Review/)
    assert.match(extracted,/1\.1\s+Evidence/)
    assert.equal(await fs.readFile(path.join(root,'Report.md'),'utf8'),original)
    assert.equal(await fs.readFile(path.join(root,'Source.md'),'utf8'),source)

    await open('Simple.md')
    await showEditorModes(page);await page.locator('#visual').click()
    await page.locator('#editor .ProseMirror h1').first().waitFor()
    const preference=page.locator('#preview-number-headings')
    const visual=page.locator('#editor .ProseMirror h2')
    const typography=async()=>{
      await page.keyboard.press('Control+,')
      await page.locator('#settings[open]').waitFor()
      if(!await preference.isVisible())await b('笔记排版').click()
    }
    const checkExportDefault=async expected=>{
      await showNoteTools(page);await page.locator('#export-note').click()
      await dlg.waitFor()
      assert.equal(await page.locator('#export-number-headings').isChecked(),expected)
      await page.locator('#export-cancel').click()
    }
    await typography()
    await preference.check()
    assert.equal(await visual.getAttribute('data-note-heading-number'),'1.1')
    assert.match(await page.locator('#theme-live').innerText(),/尚未应用/)
    await page.locator('#type-size').fill('20')
    await page.locator('#theme-cancel').click()
    assert.equal(await visual.getAttribute('data-note-heading-number'),null)
    await checkExportDefault(false)
    await typography()
    assert.equal(await preference.isChecked(),false)
    assert.equal(await page.locator('#type-size').inputValue(),'15')
    await preference.check()
    await page.locator('#theme-apply').click()
    await checkExportDefault(true)
    await typography()
    await preference.uncheck()
    await page.keyboard.press('Escape')
    await page.locator('#settings[open]').waitFor({state:'detached'})
    assert.equal(await visual.getAttribute('data-note-heading-number'),'1.1')
    assert.equal(await visual.innerText(),'Beta')
    await page.locator('#split').click()
    await page.locator('#preview h2[data-note-heading-number="1.1"]').waitFor()
    assert.equal(await page.locator('#preview h2[data-note-heading-number="1.1"]').innerText(),'Beta')
    await typography()
    await page.locator('#theme-reset').click()
    assert.equal(await preference.isChecked(),false)
    assert.equal(await page.locator('#preview h2').getAttribute('data-note-heading-number'),null)
    await page.locator('#settings-close').click()
    await page.locator('#preview h2[data-note-heading-number="1.1"]').waitFor()
    await shot('096-chapter-numbering.png')
    if(process.env.EVIDENCE_DIR){
      await open('项目复盘.md')
      const selected=page.locator('#outline-list').getByRole('button',{name:'阶段结论',exact:true})
      if(!await selected.isVisible())await page.locator('#outline-toggle').click()
      await selected.click({button:'right'})
      await page.getByRole('menuitem',{name:'导出此章节…'}).click()
      await dlg.locator('#export-note-name').getByText('阶段结论',{exact:true}).waitFor()
      await shot('096-chapter-feature.png')
      await page.locator('#export-cancel').click()
    }
    await open('手记.md')
    await page.locator('#preview h1').getByText('晨间手记').waitFor()
    await typography()
    await page.locator('#type-font').click();await page.locator('#type-font-options-song').click()
    await page.locator('#type-size').fill('20')
    await page.locator('#settings-color-nav').click()
    const apply=page.locator('#theme-apply')
    assert.equal(await apply.innerText(),'应用排版')
    await page.locator('[data-style=sketch]').click()
    assert.equal(await apply.innerText(),'应用主题和排版')
    assert.equal(await page.locator('.settings-section[data-changed]').count(),2)
    await apply.click()
    await page.locator('#settings').waitFor({state:'hidden'})
    // The native dialog dispatches "close" after it becomes hidden.
    await page.locator('.settings-section[data-changed]').first().waitFor({state:'detached'})
    const chapter=page.locator('#outline-list').getByRole('button',{name:'晨间手记',exact:true})
    if(!await chapter.isVisible())await page.locator('#outline-toggle').click()
    await chapter.click({button:'right'})
    await page.getByRole('menuitem',{name:'导出此章节…'}).click()
    await dlg.waitFor()
    assert.equal(await page.locator('#export-standard').isChecked(),true)
    await page.locator('#export-styled').check()
    assert.equal(await page.locator('#export-sample span').innerText(),'把今天的颜色留在纸上。')
    assert.equal(await page.locator('#export-sample span').evaluate(el=>getComputedStyle(el).borderLeftWidth),'0px')
    const sampleTitle=page.locator('#export-sample strong')
    assert.notEqual(await sampleTitle.evaluate(el=>getComputedStyle(el,'::after').content),'none')
    await page.locator('#export-number-headings').check()
    assert.equal(await sampleTitle.getAttribute('data-note-heading-number'),'1')
    assert.equal(await sampleTitle.innerText(),'晨间手记')
    await page.locator('#export-number-headings').uncheck()
    assert.equal(await sampleTitle.getAttribute('data-note-heading-number'),null)
    await page.locator('#export-html').click()
    await dlg.waitFor({state:'hidden'})
    const themed=await fs.readFile(path.join(tmp,'Chapter.html'),'utf8')
    assert.match(themed,/data-note-style="sketch"/)
    assert.match(themed,/data:font\/woff2;base64,/)
    assert.doesNotMatch(themed,/OMIT_PRIVATE/)
    const offline=await browser.newPage()
    await offline.context().setOffline(true)
    await offline.setContent(themed)
    await offline.evaluate(()=>document.fonts.ready)
    assert.equal(await offline.locator('body').evaluate(el=>getComputedStyle(el).fontSize),'20px')
    assert.equal(await offline.locator('body').evaluate(el=>getComputedStyle(el).getPropertyValue('--accent').trim()),'#22654D')
    assert.ok(await offline.locator('table').evaluate(el=>parseFloat(getComputedStyle(el).borderRadius)>0))
    for(const font of ['Inspiration Song','Inspiration WenKai']){
      assert.ok(await offline.evaluate(name=>[...document.fonts].some(f=>f.family.includes(name)&&f.status==='loaded'),font))
    }
    await offline.close()
    await showNoteTools(page);await page.locator('#export-note').click()
    assert.equal(await page.locator('#export-standard').isChecked(),true)
    await page.locator('#export-styled').check()
    await page.locator('#export-pdf').click()
    await dlg.waitFor({state:'hidden'})
    const wholePdf=execFileSync('pdftotext',[path.join(tmp,'Chapter.pdf'),'-'],{encoding:'utf8'})
    assert.match(wholePdf,/晨间手记/)
    assert.match(wholePdf,/OMIT_PRIVATE/)
    assert.equal(await fs.readFile(path.join(root,'手记.md'),'utf8'),styled)
    assert.deepEqual(errors,[])
    console.log('PASS: scoped and whole HTML/PDF, retained anchors, numbering, combined settings and offline fonts.')
  }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
