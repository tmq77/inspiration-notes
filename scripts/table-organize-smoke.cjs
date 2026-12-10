const {chromium}=require('playwright')
const {createServer}=require('node:http')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const assert=require('node:assert/strict')
const {Workspace}=require('../src/workspace.cjs')

const fixture = '# 计划\n\n| 类别 | 金额 | 说明 |\n| :--- | ---: | :---: |\n| **设备** | 120 | A \\| B |\n| 材料 | 180 | *次月* |\n\n后文不变。\n'

;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'table-converter-'))
 const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
 const server=createServer(async(req,res)=>{
  const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
  if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
  try{const data=await fs.readFile(asset);res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(asset)]||'application/octet-stream'}).end(data)}
  catch{res.writeHead(404).end()}
 })
 let browser
 try{
  const project=path.join(tmp,'测试');await fs.mkdir(project)
  await fs.writeFile(path.join(project,'普通.md'),fixture)
  const ws=new Workspace(path.join(tmp,'settings.json'));await ws.add(project)
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
  const page=await browser.newPage({viewport:{width:1200,height:780},reducedMotion:'reduce'})
  page.setDefaultTimeout(9000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.exposeFunction('notesSmoke',async(method,args)=>{
   try{return {ok:true,value:await ws[method](...args)}}
   catch(e){return {ok:false,code:e.code,message:e.message}}
  })
  await page.addInitScript(()=>{
   window.notes=Object.fromEntries(['projects','list','mkdir','create','read','save','image','notePaths'].map(k=>[k,(...a)=>window.notesSmoke(k,a)]))
  })
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.locator('#tree-files').getByRole('button',{name:'普通.md',exact:true}).click()
  const pm=page.locator('#editor .ProseMirror').first()
  const visual=pm.locator('table')
  const menu=page.getByRole('menu',{name:'正文编辑菜单'})
  const visualHeaders=()=>visual.locator('th').allTextContents()
  const visualCell=visual.locator('td').getByText('120',{exact:true})
  await visualCell.click({button:'right'})
  const moveLeft=menu.getByRole('menuitem',{name:'当前列左移',exact:true})
  if(process.env.EVIDENCE_DIR){
    await moveLeft.waitFor({timeout:3500});await fs.mkdir(process.env.EVIDENCE_DIR,{recursive:true})
    await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'096-table-organize.png'),animations:'disabled'})
  }
  await moveLeft.click({timeout:3500})
  assert.deepEqual(await visualHeaders(),['金额','类别','说明'])
  assert.equal(await visual.locator('th').first().evaluate(el=>el.style.textAlign),'right')
  assert.equal(await visual.locator('tr').nth(1).locator('td').first().textContent(),'120')
  await page.keyboard.press('Control+z')
  assert.deepEqual(await visualHeaders(),['类别','金额','说明'])
  await visualCell.click({button:'right'})
  await menu.getByRole('menuitem',{name:'行列互换',exact:true}).click()
  assert.deepEqual(await visualHeaders(),['类别','设备','材料'])
  assert.equal(await visual.locator('th').nth(1).locator('strong').textContent(),'设备')
  assert.equal(await visual.locator('tr').nth(2).locator('td').nth(1).textContent(),'A | B')
  assert.equal(await pm.getByText('后文不变。',{exact:true}).count(),1)
  await page.keyboard.press('Control+z')
  assert.deepEqual(await visualHeaders(),['类别','金额','说明'])

  await page.locator('#split').click()
  const source=page.locator('#source-pane .cm-content')
  const srcLine=source.locator('.cm-line').filter({hasText:'120'})
  const value=srcLine.getByText('120',{exact:true})
  if(await value.count()===1)await value.click({button:'right'})
  else await srcLine.getByText(/120/).last().click({button:'right'})
  await menu.getByRole('menuitem',{name:'行列互换',exact:true}).click()
  const preview=page.locator('#preview table')
  await preview.locator('th').getByText('设备',{exact:true}).waitFor()
  assert.deepEqual(await preview.locator('th').allTextContents(),['类别','设备','材料'])
  await page.keyboard.press('Control+z')
  await preview.locator('th').getByText('金额',{exact:true}).waitFor()
  assert.deepEqual(await preview.locator('th').allTextContents(),['类别','金额','说明'])
  assert.deepEqual(errors,[])
  console.log('PASS: visual column order/alignment, visual/source transpose, formatted cells, one-step undo, no neighboring edits.')
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
