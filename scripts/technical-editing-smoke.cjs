const {showNoteTools,showEditorModes}=require('./note-tools-test.cjs')
const {chromium}=require('playwright')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {DraftVault,registerDraftActions}=require('../src/draft-vault.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const assert=require('node:assert/strict')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-technical-'))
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
    const root=path.join(tmp,'技术笔记')
    await fs.mkdir(root)
    const formula='# 数学笔记\n\n行内公式 $f(x)=x^2$，原价 $12 特价 $8。\n\n$$\n\\int_0^1 x^2\\,dx=\\frac{1}{3}\n$$\n\n这是正文。\n'
    const normal=path.join(root,'公式.md')
    await fs.writeFile(normal,formula)
    const files=[]
    for(const size of [100,1024,5120]){
      const line='这一行用来验证长文输入与滚动。 This is a performance sample.\n'
      const repeat=Math.ceil(size*1024/Buffer.byteLength(line))
      const text='# 写作压力样本\n\n'+line.repeat(repeat)+'末行唯一关键字\n'
      const name=size+'KB.md';await fs.writeFile(path.join(root,name),text);files.push({name,text})
    }
    await fs.writeFile(path.join(root,'超长一行.md'),'a'.repeat(100000)+'\n第二行。\n')
    await fs.writeFile(path.join(root,'密集公式.md'),('# 压力公式\n\n'+Array.from({length:550},(_,i)=>'公式 $x_'+i+'=x^2$\n\n').join('')))
    await fs.writeFile(path.join(root,'坏公式.md'),'# 出错时保留公式\n\n$$\n\\thisDoesNotExist{x}\n$$\n\n代码 `$x^2$`。\n')
    await fs.writeFile(path.join(root,'表格.md'),'# 表格\n\n| A | B |\n| --- | --- |\n| A1 | B1 |\n')
    const token='build_item_'.repeat(24)
    await fs.writeFile(path.join(root,'长行内元素.md'),'# 宽度\n\n`'+token+'`\n\n$'+'x'.repeat(180)+'$\n')
    const ws=new Workspace(path.join(tmp,'settings.json')),project=await ws.add(root)
    const handlers=new Map(),vault=new DraftVault(path.join(tmp,'drafts'),id=>id===project.id)
    registerDraftActions((name,fn)=>handlers.set(name,fn),vault)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(9500)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await (handlers.has(method)?handlers.get(method)(...args):ws[method](...args))}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths','draftList','draftGet','draftPut','draftRemove'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(label,parent=page)=>parent.getByRole('button',{name:label,exact:true})
    const select=async name=>{await page.locator('#tree-files').getByRole('button',{name,exact:true}).click();await page.locator('#doc-name').getByText(name,{exact:true}).waitFor()}
    const screenshot=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    await select('公式.md')
    let formulaNode=page.locator('.ProseMirror [data-type="math_inline"]')
    await formulaNode.locator('.katex').waitFor()
    assert.equal(await formulaNode.count(),1)
    await page.locator('.ProseMirror .katex-display').waitFor()
    await formulaNode.click()
    const edit=page.locator('.milkdown-latex-inline-edit .ProseMirror')
    await edit.waitFor()
    await edit.fill('f(x)=x^3')
    await edit.press('Enter')
    await page.locator('#split').click()
    await page.locator('#preview .note-math-inline .katex').waitFor()
    assert.match(await page.locator('#source-pane .cm-content').textContent(),/\$f\(x\)=x\^3\$/)
    assert.match(await page.locator('#preview').textContent(),/原价 \$12 特价 \$8/)
    await page.locator('#preview .note-math-block .katex').waitFor()
    await screenshot('086-formula.png')
    await showNoteTools(page);await button('保存').click()
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
    assert.match(await fs.readFile(normal,'utf8'),/\$f\(x\)=x\^3\$/)

    const metrics=[]
    for(const {name} of files){
      const start=performance.now()
      await select(name)
      const source=page.locator('#source-pane .cm-content')
      await source.waitFor()
      const openMs=performance.now()-start
      if(name==='100KB.md'){assert.equal(await page.locator('#editor.large-editor').count(),0);continue}
      assert.equal(await page.locator('#editor.large-editor').count(),name==='5120KB.md'?1:0)
      assert.equal(await page.locator('#preview p').count(),0)
      await source.focus()
      const durations=await page.evaluate(async()=>{
        const el=document.querySelector('#source-pane .cm-content'),samples=[]
        for(let i=0;i<20;i++){
          const t=performance.now()
          document.execCommand('insertText',false,'b')
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
          samples.push(performance.now()-t)
        }
        return samples.sort((a,b)=>a-b)
      })
      metrics.push({file:name,openMs:Math.round(openMs),inputToTwoFramesP95Ms:Math.round(durations[18])})
      await page.keyboard.press('Control+f')
      await page.locator('#find-query').fill('末行唯一关键字')
      await page.waitForFunction(()=>document.querySelector('#find-count').textContent.includes('1 / 1'))
      await page.locator('#find-query').press('Escape')
      await page.keyboard.press('Control+End')
      if(name==='1024KB.md'){
        let backup
        for(let i=0;i<25&&!backup;i++){
          backup=await vault.get(project.id,name).catch(()=>null)
          if(!backup)await new Promise(r=>setTimeout(r,100))
        }
        assert.ok(backup)
        assert.equal(backup.text,'b'.repeat(20)+files.find(f=>f.name===name).text)
        assert.equal(await fs.readFile(path.join(root,name),'utf8'),files.find(f=>f.name===name).text)
        assert.ok(await page.locator('#outline').isHidden())
      }
      if(name==='5120KB.md'){
        const view=await source.elementHandle()
        const toggle=button('源码模式')
        await toggle.click()
        assert.equal(await toggle.getAttribute('aria-pressed'),'true')
        assert.equal(await button('预览光标附近').isVisible(),false)
        await toggle.click()
        assert.equal(await view.evaluate(e=>e===document.querySelector('#source-pane .cm-content')),true)
        assert.equal(await button('预览光标附近').isVisible(),true)
      }
      await button('预览光标附近').click()
      await page.locator('#preview').getByText(/末行唯一关键字/).waitFor()
      await page.getByText(/局部预览 · 第/).waitFor()
      await screenshot('086-large-'+name+'.png')
      await showNoteTools(page);await button('保存').click()
      await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
      const result=await fs.readFile(path.join(root,name),'utf8')
      assert.equal(result,'b'.repeat(20)+files.find(f=>f.name===name).text)
    }
    await select('超长一行.md')
    assert.equal(await page.locator('#editor.large-editor').count(),0)
    await button('预览光标附近').click()
    assert.ok((await page.locator('#preview').textContent()).length<=36015)
    await select('密集公式.md')
    await button('预览光标附近').waitFor()
    assert.equal(await page.locator('#editor.large-editor').count(),0)
    assert.equal(await page.locator('#preview .katex').count(),0)
    await select('坏公式.md')
    await page.locator('#preview .note-math-source').getByText('\\thisDoesNotExist{x}',{exact:true}).waitFor()
    assert.equal(await page.locator('#preview code').textContent(),'$x^2$')
    await page.locator('#source-pane .cm-content').fill('行'.repeat(12001))
    await button('预览光标附近').waitFor({timeout:3000})
    assert.equal(await page.locator('#preview').textContent(),'')
    await select('表格.md')
    await showEditorModes(page);await page.locator('#visual').click()
    const visual=page.locator('.ProseMirror')
    await visual.getByText('A1',{exact:true}).click()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(()=>getSelection().anchorNode.parentElement.closest('td').textContent),'B1')
    async function tableAction(label){
      await showNoteTools(page);await button('格式').click()
      await button(label,page.locator('#format-menu')).click()
    }
    await tableAction('在下方插入行')
    assert.equal(await visual.locator('tr').count(),3)
    await page.keyboard.type('B2')
    assert.deepEqual(await visual.locator('tr').nth(2).locator('td').allTextContents(),['','B2'])
    assert.equal(await visual.locator('tr').nth(1).locator('td').last().textContent(),'B1')
    await tableAction('在右侧插入列')
    assert.equal(await visual.locator('tr').first().locator('th').count(),3)
    assert.equal(await page.evaluate(()=>getSelection().focusNode.parentElement.closest('td,th')?.cellIndex),2)
    await tableAction('当前列居中')
    await showNoteTools(page);await button('格式').click()
    await screenshot('086-table.png')
    await page.keyboard.press('Escape')
    assert.equal(await visual.locator('th').nth(2).evaluate(el=>getComputedStyle(el).textAlign),'center')
    await page.locator('#split').click()
    await page.locator('#preview th[data-note-align="center"]').waitFor()
    await showEditorModes(page);await page.locator('#visual').click()
    await visual.getByText('B1',{exact:true}).click()
    await tableAction('删除当前列')
    assert.equal(await visual.locator('tr').first().locator('th').count(),2)
    await visual.getByText('A1',{exact:true}).click()
    await tableAction('删除当前行')
    assert.equal(await visual.locator('tr').count(),2)
    await select('长行内元素.md')
    await page.setViewportSize({width:760,height:540})
    for(const selector of ['.ProseMirror [data-type="math_inline"]','#preview .note-math-inline']){
      const math=page.locator(selector)
      await math.locator('.katex').waitFor()
      const layout=await math.evaluate(async m=>{
        await document.fonts.ready
        const pane=m.closest('.pane'),code=pane.querySelector('p > code')
        return {overflow:pane.scrollWidth-pane.clientWidth,wrap:code.getClientRects().length>1,
          code:code.textContent,local:m.scrollWidth>m.clientWidth&&getComputedStyle(m).overflowX==='auto'}
      })
      assert.deepEqual(layout,{overflow:0,wrap:true,code:token,local:true})
      if(selector.startsWith('.ProseMirror'))await page.locator('#split').click()
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify(metrics))
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
