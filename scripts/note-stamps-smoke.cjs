const assert=require('node:assert/strict')
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const {createServer}=require('node:http')
const {chromium}=require('playwright')

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-stamps-'))
  let server,browser
  try{
    const {build}=await import('vite'),entry=path.resolve(__dirname,'../src/note-stamps.mjs'),theme=path.resolve(__dirname,'../src/theme.css')
    await fs.writeFile(path.join(temp,'index.html'),'<html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src data:"><title>灵感</title></head><body style="--accent:#57428e;--active:#eee7fa;--ink:#252535;--muted:#59596c;--paper:#fff;--raised:#fff;--wash:#f7f5f9;--line:#e2dcec;--control-edge:#8d839d;--focus:#57428e"><button id="open">打开印章</button><script type="module" src="./entry.mjs"></script></body></html>')
    await fs.writeFile(path.join(temp,'entry.mjs'),
      'import '+JSON.stringify(theme)+'; import {mountNoteStamps} from '+JSON.stringify(entry)+';\n'+String.raw`
window.results=[]
window.editable=true
const stamps=mountNoteStamps({
  canInsert:()=>window.editable,
  insertPng:async(file,meta)=>{
    const read=new FileReader()
    const url=await new Promise(resolve=>{read.onload=()=>resolve(read.result);read.readAsDataURL(file)})
    const image=new Image()
    image.src=url;await image.decode()
    const canvas=document.createElement('canvas')
    canvas.width=image.naturalWidth;canvas.height=image.naturalHeight
    const painter=canvas.getContext('2d');painter.drawImage(image,0,0)
    const pixels=painter.getImageData(0,0,canvas.width,canvas.height).data
    const paints={}
    for(let i=0;i<pixels.length;i+=4)if(pixels[i+3]===255){
      const rgb=[pixels[i],pixels[i+1],pixels[i+2]].join(',')
      paints[rgb]=(paints[rgb]||0)+1
    }
    const mainInk=Object.entries(paints).sort((a,b)=>b[1]-a[1])[0]?.[0]
    window.results.push({name:file.name,type:file.type,size:file.size,meta,mainInk,width:canvas.width,height:canvas.height})
  }
})
document.querySelector('#open').onclick=()=>stamps.open()
`)
    await build({configFile:false,root:temp,logLevel:'error'})
    server=createServer(async(req,res)=>{
      const file=path.join(temp,'dist',req.url==='/'?'index.html':req.url)
      try{res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.css':'text/css'}[path.extname(file)]);res.end(await fs.readFile(file))}
      catch{res.writeHead(404).end()}
    })
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:780,height:560},reducedMotion:'reduce'})
    page.setDefaultTimeout(2500)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    await page.goto('http://127.0.0.1:'+server.address().port)
    const open=page.getByRole('button',{name:'打开印章'}),dialog=page.getByRole('dialog',{name:'手账印章'})
    const choose=name=>dialog.getByRole('button',{name,exact:true})
    const apply=choose('插入印章')
    await open.click();await dialog.waitFor()
    assert.equal(await dialog.locator('.stamp-card').count(),6)
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'})
    assert.equal(await page.evaluate(()=>results.length),0)
    await open.click()
    await choose('完成').click()
    const hex=dialog.getByRole('textbox',{name:'HEX 色值'})
    await hex.fill('#334')
    assert.equal(await apply.isDisabled(),true)
    await hex.fill('#235187')
    assert.equal(await apply.isDisabled(),false)
    if(process.env.STAMPS_SCREENSHOT)await page.screenshot({path:process.env.STAMPS_SCREENSHOT})
    await apply.click();await dialog.waitFor({state:'hidden'})
    const [result]=await page.evaluate(()=>results)
    assert.deepEqual({...result,size:0},{name:'stamp-done.png',type:'image/png',size:0,meta:{alt:'手账印章：完成'},mainInk:'35,81,135',width:216,height:94})
    assert.ok(result.size>1024&&result.size<98*1024)
    await page.evaluate(()=>{document.documentElement.style.setProperty('--accent','#147759');window.editable=false})
    await open.click()
    assert.equal(await dialog.isVisible(),false)
    assert.equal(await page.evaluate(()=>results[0].mainInk),'35,81,135')
    assert.deepEqual(errors,[])
    console.log('PASS: offline stamp chooser, keyboard cancellation, valid color, PNG, accessible alt text, frozen ink and read-only guard.')
  }finally{
    await browser?.close();server?.close()
    await fs.rm(temp,{recursive:true,force:true})
  }
})().catch(error=>{console.error(error);process.exitCode=1})
