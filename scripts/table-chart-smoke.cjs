const assert=require('node:assert/strict')
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const {createServer}=require('node:http')
const {chromium}=require('playwright')

;(async()=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-chart-'))
  let server,browser
  try{
    const entry=path.resolve(__dirname,'../src/table-chart.mjs'),theme=path.resolve(__dirname,'../src/theme.css')
    await fs.writeFile(path.join(tmp,'index.html'),`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:"><title>表格出图</title></head><body><button id="open">测试表格</button><script type="module" src="./entry.mjs"></script></body></html>`)
    await fs.writeFile(path.join(tmp,'entry.mjs'),`import ${JSON.stringify(theme)}
import {mountTableChart} from ${JSON.stringify(entry)}
window.results=[]
window.mode='fail'
const open=document.getElementById('open')
const chart=mountTableChart({insertPng:async(file,{alt,context})=>{
  if(mode==='fail')return false
  const img=await createImageBitmap(file)
  const bytes=new Uint8Array(await file.arrayBuffer())
  results.push({name:file.name,type:file.type,size:file.size,width:img.width,height:img.height,signature:[...bytes.slice(0,8)],alt,context})
  img.close()
},onInserted:()=>open.focus()})
open.onclick=()=>chart.open({headers:['季度','出货量','损益','缺失'],rows:[['春季','120','-40',''],['夏季','180','40',''],['秋季','0','18',''],['冬季','80','20','']],context:'capture',opener:open})
`)
    const {build}=await import('vite')
    // Waiting for the regression to turn green starts at the real import/build.
    await build({configFile:false,root:tmp,logLevel:'error'})
    server=createServer(async(req,res)=>{
      const file=path.join(tmp,'dist',req.url==='/'?'index.html':req.url)
      try{res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]);res.end(await fs.readFile(file))}
      catch{res.writeHead(404).end()}
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1000,height:740},reducedMotion:'reduce'})
    page.setDefaultTimeout(3000)
    const errors=[],external=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith('http://127.0.0.1:'))external.push(req.url())})
    await page.goto('http://127.0.0.1:'+server.address().port)
    const opener=page.getByRole('button',{name:'测试表格'}),dlg=page.getByRole('dialog',{name:'表格一键出图'})
    const pick=name=>dlg.getByRole('button',{name,exact:true})
    const apply=pick('插入图片'),numeric=dlg.getByLabel('数值列')
    await opener.click();await dlg.waitFor()
    assert.equal(await dlg.getByRole('img').count(),1)
    await page.keyboard.press('Escape');await dlg.waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>results.length),0)
    await opener.click();await pick('折线图').click()
    assert.equal(await pick('折线图').getAttribute('aria-pressed'),'true')
    await pick('饼图').click()
    await numeric.selectOption('2')
    assert.equal(await apply.isDisabled(),true)
    assert.match(await dlg.getByRole('status').textContent(),/负数/)
    await numeric.selectOption('3')
    assert.equal(await apply.isDisabled(),true)
    assert.match(await dlg.getByRole('status').textContent(),/没有可用/)
    await numeric.selectOption('1')
    assert.equal(await apply.isEnabled(),true)
    if(process.env.TABLE_CHART_SCREENSHOT)await page.screenshot({path:process.env.TABLE_CHART_SCREENSHOT})
    await apply.click()
    await dlg.getByRole('status').filter({hasText:'当前位置已变更'}).waitFor()
    assert.equal(await page.evaluate(()=>results.length),0)
    await page.evaluate(()=>{mode='success'})
    await apply.click();await dlg.waitFor({state:'hidden'})
    const [result]=await page.evaluate(()=>results)
    assert.ok(result.size>1024)
    assert.deepEqual({...result,size:0},{name:'table-chart-pie.png',type:'image/png',size:0,width:1920,height:1020,signature:[137,80,78,71,13,10,26,10],alt:'出货量 · 饼图',context:'capture'})
    assert.equal(await opener.evaluate(el=>document.activeElement===el),true)
    assert.deepEqual(errors,[]);assert.deepEqual(external,[])
    console.log('PASS: offline chart chooser, live types and source columns, unsafe values, cancel, stale commit, PNG and no external requests.')
  }finally{await browser?.close();server?.close();await fs.rm(tmp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
