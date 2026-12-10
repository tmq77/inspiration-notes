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
  const headers=()=>visual.locator('th').allTextContents()
  const records=()=>visual.locator('tbody[data-content-dom] tr').evaluateAll(rows=>rows.map(row=>Array.from(row.cells).map(c=>c.textContent)))
  const wrapper=pm.locator('.milkdown-table-block')
  const col=wrapper.locator('[data-role="col-drag-handle"]')
  const row=wrapper.locator('[data-role="row-drag-handle"]')
  const rail=page.locator('.note-table-drop-rail')
  const third=visual.locator('th').nth(2)
  const center=async el=>{
    const r=await el.boundingBox()
    return {x:r.x+r.width/2,y:r.y+r.height/2}
  }
  async function start(cell,handle,target){
    await cell.hover()
    await handle.waitFor()
    const p=await center(handle),q=await center(target)
    await page.mouse.move(p.x,p.y)
    await page.mouse.down()
    await page.mouse.move(q.x,q.y,{steps:8})
  }
  await start(visual.locator('th').first(),col,third)
  await rail.waitFor()
  assert.equal(await rail.getAttribute('data-axis'),'column')
  assert.deepEqual(await headers(),['类别','金额','说明'])
  if(process.env.EVIDENCE_DIR){
    await fs.mkdir(process.env.EVIDENCE_DIR,{recursive:true})
    await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'097-table-drag.png'),animations:'disabled'})
  }
  await page.mouse.up()
  assert.deepEqual(await headers(),['金额','说明','类别'])
  assert.equal(await visual.locator('th').last().evaluate(el=>el.style.textAlign),'left')
  assert.equal(await visual.locator('td strong').count(),1)
  await page.keyboard.press('Control+z')
  assert.deepEqual(await headers(),['类别','金额','说明'])

  const first=visual.locator('td').getByText('120',{exact:true})
  const second=visual.locator('td').getByText('180',{exact:true})
  await start(first,row,second)
  await rail.waitFor()
  assert.equal(await rail.getAttribute('data-axis'),'row')
  await page.mouse.up()
  assert.deepEqual((await records()).map(r=>r[0]),['类别','材料','设备'])
  await page.keyboard.press('Control+z')
  assert.deepEqual((await records()).map(r=>r[0]),['类别','设备','材料'])
  await start(first,row,visual.locator('th').first())
  await rail.waitFor({state:'hidden'})
  await page.mouse.up()
  assert.deepEqual((await records()).map(r=>r[0]),['类别','设备','材料'])
  await start(first,row,second)
  await rail.waitFor()
  await page.keyboard.press('Escape')
  await rail.waitFor({state:'hidden'})
  await page.mouse.up()
  assert.deepEqual((await records()).map(r=>r[0]),['类别','设备','材料'])

  await first.click()
  await page.keyboard.press('Alt+Shift+ArrowDown')
  assert.deepEqual((await records()).map(r=>r[0]),['类别','材料','设备'])
  await page.keyboard.press('Control+z')
  await visual.locator('th').first().click()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  assert.deepEqual(await headers(),['金额','类别','说明'])
  await page.keyboard.press('Control+z')
  assert.deepEqual(await headers(),['类别','金额','说明'])
  assert.equal(await pm.getByText('后文不变。',{exact:true}).count(),1)
  assert.deepEqual(errors,[])
  console.log('PASS: visual table handles, drop indicator, row and column drag, immutable header, keyboard reorder, alignment and single undo.')
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
