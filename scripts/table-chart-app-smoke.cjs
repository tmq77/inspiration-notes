const {showNoteTools}=require('./note-tools-test.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {createServer}=require('node:http')
const {chromium}=require('playwright')
const {Workspace}=require('../src/workspace.cjs')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-chart-app-'))
  const root=path.join(tmp,'青屿工作室')
  const dist=path.resolve(process.env.APP_DIST??path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{const data=await fs.readFile(asset);res.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(asset)]||'application/octet-stream'}).end(data)}
    catch{res.writeHead(404).end()}
  })
  let browser
  try{
    await fs.mkdir(root)
    const name='四季销量回顾.md',file=path.join(root,name)
    const original='# 四季销量回顾\n\n按季度统计两款主力商品的出货量。制图前可切换数值列，比较季节变化。\n\n| 季度 | 手账出货量 | 贴纸出货量 |\n| :--- | ---: | ---: |\n| 春季 | 120 | 90 |\n| 夏季 | 180 | 130 |\n| 秋季 | 160 | 110 |\n| 冬季 | 140 | 170 |\n\n## 下一步\n\n继续比较各季度的渠道表现。\n'
    await fs.writeFile(file,original)
    await fs.writeFile(path.join(root,'商品目录.md'),'# 商品目录\n')
    await fs.writeFile(path.join(root,'补货计划.md'),'# 补货计划\n')
    const workspace=new Workspace(path.join(tmp,'projects.json'));await workspace.add(root)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage']})
    const page=await browser.newPage({viewport:{width:1380,height:850},reducedMotion:'reduce'})
    page.setDefaultTimeout(6500)
    const errors=[],exports={}
    page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('chartAppBridge',async(method,args)=>{
      try{
        if(method==='exportDocument'){exports[args[0]]=args[2];return {ok:true,value:{name:'销量.'+args[0]}}}
        return {ok:true,value:await workspace[method](...args)}
      }catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','exportDocument'].map(key=>[key,(...args)=>window.chartAppBridge(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    await page.locator('#tree-files').getByRole('button',{name,exact:true}).click()
    const pm=page.locator('.ProseMirror'),visualTable=pm.locator('table')
    await visualTable.getByText('春季',{exact:true}).waitFor()
    const visualRows=await visualTable.locator("tr").allTextContents()
    const dialog=page.getByRole('dialog',{name:'表格一键出图'})
    const menu=page.getByRole('menu',{name:'正文编辑菜单'})
    const source=page.locator('#source-pane .cm-content'),preview=page.locator('#preview')
    const action=async(locator)=>{
      await locator.click({button:'right',position:{x:10,y:10}})
      await menu.getByRole('menuitem',{name:/表格.*出图/}).click()
      await dialog.waitFor()
    }
    const insert=async name=>{
      await dialog.getByRole('button',{name,exact:true}).click()
      await dialog.getByRole('button',{name:'插入图片',exact:true}).click()
      await dialog.waitFor({state:'hidden'})
    }
    await action(visualTable.getByText('春季',{exact:true}))
    await dialog.getByRole('button',{name:'饼图',exact:true}).click()
    await dialog.getByLabel('数值列').selectOption('2')
    if(process.env.CHART_APP_SCREENSHOT)await page.screenshot({path:process.env.CHART_APP_SCREENSHOT})
    await dialog.getByRole('button',{name:'插入图片',exact:true}).click()
    await dialog.waitFor({state:'hidden'})
    const visualChart=pm.locator('img[alt="贴纸出货量 · 饼图"]')
    await visualChart.waitFor()
    assert.ok(await visualChart.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('.ProseMirror h2'))&Node.DOCUMENT_POSITION_FOLLOWING)))
    assert.deepEqual(await visualTable.locator("tr").allTextContents(),visualRows)
    assert.equal(await fs.readFile(file,'utf8'),original)
    await assert.rejects(fs.readdir(path.join(root,'assets')),e=>e.code==='ENOENT')
    await pm.focus();await page.keyboard.press('Control+z')
    await visualChart.waitFor({state:'detached'})

    await page.locator('#split').click();await source.waitFor()
    await action(source.locator('.cm-line').filter({hasText:'| 春季 | 120 | 90 |'}))
    await insert('柱状图')
    const bar=preview.locator('img[alt="手账出货量 · 柱状图"]')
    await bar.waitFor()
    assert.ok(await bar.evaluate(el=>Boolean(el.compareDocumentPosition(document.querySelector('#preview h2'))&Node.DOCUMENT_POSITION_FOLLOWING)))
    assert.equal(await preview.locator('table tbody tr').count(),4)
    assert.equal(await fs.readFile(file,'utf8'),original)
    await source.focus();await page.keyboard.press('Control+z')
    await bar.waitFor({state:'detached'})
    await action(source.locator('.cm-line').filter({hasText:'| 春季 | 120 | 90 |'}))
    await insert('柱状图');await bar.waitFor()
    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const markdown=await fs.readFile(file,'utf8')
    const link=markdown.match(/!\[手账出货量 · 柱状图\]\((assets\/img-[a-z0-9-]+\.png)\)/)
    assert.ok(link,markdown)
    assert.ok(markdown.includes(original.slice(original.indexOf('| 季度'),original.indexOf('## 下一步')).trimEnd()),'the Markdown table is byte-identical in split mode')
    assert.ok(markdown.indexOf(link[0])>markdown.indexOf('| 冬季 |'))
    assert.ok(markdown.indexOf(link[0])<markdown.indexOf('## 下一步'))
    const png=await fs.readFile(path.join(root,link[1]))
    assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10])
    assert.equal((await fs.readdir(path.join(root,'assets'))).length,1)
    await page.reload()
    await preview.locator('img[alt="手账出货量 · 柱状图"]').waitFor()
    await showNoteTools(page);await page.getByRole('button',{name:'导出笔记',exact:true}).click()
    await page.getByRole('dialog',{name:'导出当前笔记'}).getByRole('button',{name:/导出 HTML/}).click()
    await page.getByText('已导出 销量.html。',{exact:true}).waitFor()
    assert.ok(exports.html.includes(png.toString('base64')))
    assert.deepEqual(errors,[])
    console.log('PASS: charts from visual/source table context, no on-disk mutation before saving, visual undo, position between table and next heading, ordinary PNG and offline export.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{force:true,recursive:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
