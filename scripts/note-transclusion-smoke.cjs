const {showNoteTools}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {createServer}=require('node:http')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')
const {probeExternalNote}=require('../src/external-note-refresh.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-reference-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const root=path.join(tmp,'团队手账'),folder=path.join(root,'会议')
  const current=path.join(root,'产品周报.md'),target=path.join(folder,'里程碑.md'),moved=path.join(folder,'已归档.md')
  const backup=path.join(folder,'替代记录.md')
  const original='# 产品周报\n\n本周进展参考会议里的最新结论。\n'
  const source='# 里程碑会议\n\n## 最新结论\n\n本周上线 3 项改进。\n\n![里程碑缩略图](./蓝图.png)\n\n### 细节\n\n保持 Markdown 和源图完整。\n\n## 讨论过程\n\n不属于引用的内容。\n'
  const fallback='# 归档\n\n<a id="section-ed81e1"></a>\n\n## 正式回顾\n\n新的来源可以安全重新定位。\n'
  const server=createServer(async(req,res)=>{
    const file=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!file.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{
      res.setHeader('Content-Type',({'.html':'text/html','.css':'text/css','.js':'text/javascript'})[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await fs.mkdir(folder,{recursive:true})
    await fs.writeFile(current,original)
    await fs.writeFile(target,source)
    await fs.writeFile(backup,fallback)
    const workspace=new Workspace(path.join(tmp,'prefs.json'));await workspace.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1440,height:850},reducedMotion:'reduce'})
    const raster=await page.evaluate(()=>{
      const canvas=document.createElement('canvas');canvas.width=240;canvas.height=108
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='#e8edf5';ctx.fillRect(0,0,240,108)
      ctx.fillStyle='#324364';ctx.font='600 14px sans-serif';ctx.fillText('MILESTONE / 03',13,24)
      const colours=['#526595','#55796c','#8e6972']
      for(let i=0;i<3;i++){
        const x=13+i*75;ctx.fillStyle=colours[i];ctx.fillRect(x,42,64,48)
        ctx.fillStyle='#fff';ctx.font='600 15px sans-serif';ctx.fillText('0'+(i+1),x+10,73)
      }
      return canvas.toDataURL().split(',')[1]
    })
    await fs.writeFile(path.join(folder,'蓝图.png'),Buffer.from(raster,'base64'))
    page.setDefaultTimeout(13000)
    let exported,referenceProbeCount=0
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('callReferenceNote',async(method,args)=>{
      try{
        if(method==='externalNoteProbe'){
          const value=await probeExternalNote(workspace,...args)
          if(args[1]==='会议/里程碑.md')referenceProbeCount++
          return {ok:true,value}
        }
        if(method==='exportDocument'){assert.equal(args[0],'html');exported=args[2];return {ok:true,value:{name:'周报.html'}}}
        return {ok:true,value:await workspace[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.exposeFunction('referenceProbeCount',()=>referenceProbeCount)
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument','externalNoteProbe'].map(
        key=>[key,(...args)=>window.callReferenceNote(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const btn=(name,parent=page)=>parent.getByRole('button',{name,exact:typeof name==='string'})
    const capture=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    await btn('产品周报.md',page.locator('#tree-files')).click()
    await page.locator('#split').click()
    const editor=page.locator('#source-pane .cm-content')
    await editor.focus();await page.keyboard.press('Control+End')
    await showNoteTools(page);await btn('段落').click()
    await page.getByRole('menuitem',{name:/引用另一篇正文/}).click()
    const picker=page.getByRole('dialog',{name:'引用另一篇正文'})
    await picker.locator('#heading-picker-results').getByRole('button',{name:/里程碑\.md/}).click()
    await picker.locator('#heading-picker-results').getByRole('button',{name:/^最新结论 /}).click()
    await btn('插入引用',picker).click()
    assert.equal(await fs.readFile(target,'utf8'),source,'first click must not write another file')
    await btn('确认写入并插入',picker).click()
    const card=page.locator('#preview .note-transclusion')
    await card.getByRole('heading',{name:'最新结论',exact:true}).waitFor()
    const anchored=await fs.readFile(target,'utf8')
    const id=anchored.match(/<a id="(section-[a-f0-9]+)"><\/a>/)?.[1]
    assert.ok(id,'anchor saved only after confirmation')
    assert.equal(anchored.replace(/<a id="section-[a-f0-9]+"><\/a>\n\n/,''),source)
    assert.match(await editor.innerText(),new RegExp(id))
    assert.match(await card.innerText(),/本周上线 3 项改进/)
    assert.doesNotMatch(await card.innerText(),/不属于引用/)
    const picture=card.locator('img')
    await picture.waitFor()
    await page.waitForFunction(()=>document.querySelector('#preview .note-transclusion img')?.naturalWidth===240)
    await capture('095-dynamic-reference.png')
    await card.getByRole('button',{name:/查看图片/}).click()
    const viewer=page.getByRole('dialog',{name:'图片查看器'})
    await viewer.waitFor()
    await page.keyboard.press('Escape')
    await viewer.waitFor({state:'hidden'})

    // The referencing note must not expose the source tab's unsaved draft.
    await card.getByRole('link',{name:/来源/}).click()
    await page.locator('#doc-name').getByText('里程碑.md',{exact:true}).waitFor()
    if(!await editor.isVisible())await page.locator('#split').click()
    await editor.focus();await page.keyboard.press('Control+a')
    await page.keyboard.insertText(anchored.replace('本周上线 3 项改进。','DRAFT_ONLY 未保存内容。'))
    await editor.getByText(/DRAFT_ONLY/).waitFor()
    assert.equal(await fs.readFile(target,'utf8'),anchored)
    await page.locator('#tabs .tab-open[title$="产品周报.md"]').click()
    await card.getByText('本周上线 3 项改进。',{exact:true}).waitFor()
    assert.doesNotMatch(await card.innerText(),/DRAFT_ONLY/)


    await showNoteTools(page);await btn('导出笔记').click()
    await btn(/导出 HTML/).click()
    await page.getByText(/已导出 周报\.html/).waitFor()
    assert.match(exported,/本周上线 3 项改进/)
    assert.match(exported,/data:image\/png;base64/)
    assert.doesNotMatch(exported,/不属于引用|inspiration:include|DRAFT_ONLY/)
    assert.equal(await fs.readFile(current,'utf8'),original)

    await showNoteTools(page);await btn('纯阅读模式').click()
    const readonly=page.locator('.nr-paper .note-transclusion')
    await readonly.getByText('本周上线 3 项改进。',{exact:true}).waitFor()
    assert.equal(await readonly.getByRole('button',{name:'转为静态摘录'}).count(),0)
    await page.keyboard.press('Escape')
    await readonly.waitFor({state:'hidden'})

    await card.getByRole('button',{name:'转为静态摘录'}).click()
    await card.waitFor({state:'hidden'})
    const staticText=await editor.innerText()
    assert.match(staticText,/\[来源\]\(/)
    assert.match(staticText,/本周上线 3 项改进/)
    assert.doesNotMatch(staticText,/inspiration:include/)
    assert.equal(await fs.readFile(target,'utf8'),anchored)
    const official=anchored.replace('本周上线 3 项改进。','正式保存：本周上线 4 项改进。')
    await fs.writeFile(target,official)
    await page.locator('#preview').getByText('本周上线 3 项改进。',{exact:true}).waitFor()
    assert.doesNotMatch(await page.locator('#preview').innerText(),/正式保存|DRAFT_ONLY/)
    await editor.focus();await page.keyboard.press('Control+z')
    await card.getByText('正式保存：本周上线 4 项改进。',{exact:true}).waitFor()
    await showNoteTools(page);await btn('保存').click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    assert.match(await fs.readFile(current,'utf8'),/inspiration:include/)

    await page.waitForFunction(async()=>await window.referenceProbeCount()>1)
    await fs.rename(target,moved)
    await card.getByText('找不到来源笔记，或暂时无法读取。',{exact:true}).waitFor()
    await capture('095-reference-repair.png')
    await btn('重新定位',card).click()
    const repair=page.getByRole('dialog',{name:'重新定位正文引用'})
    await repair.locator('#heading-picker-results').getByRole('button',{name:/替代记录\.md/}).click()
    await repair.locator('#heading-picker-results').getByRole('button',{name:/正式回顾/}).click()
    await btn('更新引用',repair).click()
    await card.getByText('新的来源可以安全重新定位。',{exact:true}).waitFor()
    assert.equal(await fs.readFile(backup,'utf8'),fallback)
    assert.equal(await fs.readFile(moved,'utf8'),official)
    assert.deepEqual(errors,[])
    console.log('PASS: real workspace confirmed anchors, project-local image, live reference, HTML export, reader, one-step source draft excluded, static immutability and undo, automatically detected source rename and explicit repair.')
  }finally{
    if(browser)await browser.close()
    await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
