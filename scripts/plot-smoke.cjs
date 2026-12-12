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
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-plot-'))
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
    const root=path.join(tmp,'函数研究')
    await fs.mkdir(root)
    const fence=x=>'```plot\n'+x+'\n```\n'
    const comparison='x: [-4, 4]\ny: [-2, 8]\ny = x^2\ny = 2*x+1'
    const offGrid='x: [-1, 1]\ny: [-10, 10]\ny = 1/(x-0.17)\ny = sqrt(x)'
    const first=path.join(root,'函数课.md'),invalid=path.join(root,'断点与错误.md'),exact=path.join(root,'恰好5MiB.md'),big=path.join(root,'超过5MiB.md')
    const note='# 曲线练习\n\n比较一个抛物线和一条直线。\n'
    await fs.writeFile(first,note)
    await fs.writeFile(invalid,'# 错误不影响其他图\n\n'+fence('y = window.alert(1)')+'\n'+fence(offGrid))
    const edge=5*1024*1024,largeTail='\n\n尾部函数图\n\n'+fence(comparison),line='一段反复出现的测试正文。\n'
    const repeat=Math.floor((edge-Buffer.byteLength(largeTail))/Buffer.byteLength(line))
    const body=line.repeat(repeat)
    const sizeExact=body+'x'.repeat(edge-Buffer.byteLength(body+largeTail))+largeTail
    assert.equal(Buffer.byteLength(sizeExact),edge)
    await fs.writeFile(exact,sizeExact);await fs.writeFile(big,sizeExact+'\n')
    const many=path.join(root,'多图.md')
    await fs.writeFile(many,'# 多图\n\n'+Array.from({length:32},(_,i)=>'## 第 '+i+' 张\n\n'+fence('y = sin(x)+'+i)+'\n').join('\n'))
    const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(root)
    await new Promise(r=>server.listen(0,'127.0.0.1',r))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1250,height:800},reducedMotion:'reduce'})
    page.setDefaultTimeout(8000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('notesSmoke',async(method,args)=>{
      try{return {ok:true,value:await ws[method](...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','relocate','notePaths'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const button=(label,parent=page)=>parent.getByRole('button',{name:label,exact:true})
    const select=async name=>{await button(name,page.locator('#tree-files')).click();await page.locator('#doc-name').getByText(name,{exact:true}).waitFor()}
    const screenshot=async name=>{if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,name),animations:'disabled'})}
    await select('函数课.md')
    await showNoteTools(page);await button('格式').click()
    await button('插入函数图').click()
    const dialog=page.getByRole('dialog',{name:'插入函数图'})
    await dialog.getByRole('tab',{name:'源码'}).click()
    const field=dialog.getByLabel('函数与坐标轴')
    await field.fill('y = sqrt()')
    await dialog.locator('.plot-error').waitFor()
    assert.equal(await button('插入图块',dialog).isDisabled(),true)
    await field.fill(comparison)
    await dialog.locator('.plot-curve').first().waitFor()
    await screenshot('087-insert.png')
    await button('插入图块',dialog).click()
    const visual=page.locator('.ProseMirror .plot-card')
    await visual.locator('.plot-curve').first().waitFor()
    assert.equal(await visual.locator('.plot-curve').count(),2)
    await button('编辑',visual).click()
    const edit=page.getByRole('dialog',{name:'编辑函数图'})
    await edit.getByLabel('函数与坐标轴').fill(comparison.replace('2*x+1','3*x+1'))
    await button('应用图块',edit).click()
    await visual.getByText('y = 3*x+1',{exact:true}).waitFor()
    await page.locator('#split').click()
    const card=page.locator('#preview .plot-card')
    await card.getByText('y = 3*x+1',{exact:true}).waitFor()
    const graph=card.locator('.plot-svg')
    await graph.hover({position:{x:160,y:90}})
    await card.getByText(/x = .*曲线 1/).waitFor()
    const points=card.locator('.plot-curve').first()
    const rawBefore=await points.getAttribute('points')
    await button('放大函数图',card).click()
    assert.notEqual(await points.getAttribute('points'),rawBefore)
    await button('复位函数图',card).click()
    assert.equal(await points.getAttribute('points'),rawBefore)
    await screenshot('087-split.png')
    await showNoteTools(page);await button('保存').click()
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
    const saved=await fs.readFile(first,'utf8')
    assert.match(saved,/```plot\n[\s\S]*y = 3\*x\+1\n```/)
    await page.reload()
    await page.locator('#preview .plot-card').getByText('y = 3*x+1',{exact:true}).waitFor()

    await select('断点与错误.md')
    await page.locator('#preview .plot-error').getByText(/第 1 行/).waitFor()
    await page.locator('#preview [data-curve="0"]').first().waitFor()
    assert.ok(await page.locator('#preview [data-curve="0"]').count()>=2)
    await select('多图.md')
    await page.locator('#preview .plot-svg').first().waitFor()
    assert.ok(await page.locator('#preview .plot-svg').count()<10)
    await page.locator('#preview').getByRole('heading',{name:'第 31 张',exact:true}).scrollIntoViewIfNeeded()
    await page.locator('#preview .plot-shell').last().locator('.plot-svg').waitFor()

    for(const [file,light] of [['恰好5MiB.md',false],['超过5MiB.md',true]]){
      await select(file)
      const source=page.locator('#source-pane .cm-content')
      await source.waitFor()
      assert.equal(await page.locator('#editor.large-editor').count(),Number(light))
      assert.equal(await page.locator('#preview .plot-svg').count(),0)
      assert.equal(await page.locator('#visual').isDisabled(),light)
      if(light){
        const cm=await source.elementHandle()
        await showEditorModes(page);await page.locator('#mode-source').click()
        await page.locator('#editor.source-only').waitFor()
        await showEditorModes(page);await page.locator('#mode-split').click()
        assert.equal(await page.locator('#editor-mode').innerText(),'双栏')
        assert.equal(await cm.evaluate(el=>el===document.querySelector('#source-pane .cm-content')),true)
      }
      await source.focus()
      await page.keyboard.press('Control+End')
      await button('预览光标附近').click()
      await page.locator('#preview .plot-shell').scrollIntoViewIfNeeded()
      await page.locator('#preview .plot-svg').waitFor()
      if(light){
        await page.locator('#preview .plot-svg').scrollIntoViewIfNeeded()
        await screenshot('087-large.png')
        await source.focus();await page.keyboard.press('Control+End');await page.keyboard.insertText('末')
        await showNoteTools(page);await button('保存').click()
        await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('已保存'))
        assert.equal(await fs.readFile(big,'utf8'),sizeExact+'\n末')
      }
    }
    assert.deepEqual(errors,[])
    console.log('PASS: visual and split plot round trip, interactive controls, discontinuities, lazy offscreen charts, exact 5 MiB boundary and full-size save.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(r=>server.close(r))
    await fs.rm(tmp,{recursive:true,force:true})
  }
})().catch(e=>{console.error(e);process.exitCode=1})
