const {showNoteTools}=require('./note-tools-test.cjs')
const {attachNativeTools,invokeNativeTool}=require('./native-tools-test.cjs')
const { chromium }=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const os=require('node:os')
const {createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const {registerExportActions}=require('../src/export-actions.cjs')

async function main(){
  const dist=process.env.APP_DIST??path.resolve(__dirname,'../dist')
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'screenshot-annotator-'))
  const root=path.join(tmp,'截图工坊')
  const server=createServer(async(req,res)=>{
    const asset=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
    if(!asset.startsWith(dist+path.sep))return res.writeHead(404).end()
    try{res.writeHead(200,{'Content-Type':{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(asset)]||'application/octet-stream'}).end(await fs.readFile(asset))}
    catch{res.end()}
  })
  let browser,clipboard
  try{
    await fs.mkdir(root)
    await fs.writeFile(path.join(root,'截图.md'),'# 截图实验\n\n先保留这段正文。\n')
    const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
    const handlers={}
    registerExportActions((id,fn)=>{handlers[id]=fn},{writeImage:async value=>{clipboard=value}})
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch({
      ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),
      args:['--no-sandbox','--disable-dev-shm-usage']
    })
    const page=await browser.newPage({viewport:{width:1110,height:760}})
    const failures=[]
    page.on('pageerror',error=>failures.push(error.message))
    await page.exposeFunction('shotBridge',async(method,args)=>{
      try{return {ok:true,value:handlers[method]?await handlers[method](...args):await ws[method](...args)}}
      catch(e){return {ok:false,code:e.code,message:e.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','copyPlotImage'].map(k=>[k,(...args)=>window.shotBridge(k,args)]))
    })
    await attachNativeTools(page)
    await page.goto('http://127.0.0.1:'+server.address().port)
    const openShot=()=>invokeNativeTool(page,'screenshot-annotator')
    await openShot()
    await page.evaluate(async()=>{
      const img=document.createElement('canvas')
      img.width=240;img.height=160
      const g=img.getContext('2d');g.fillStyle='#cbedff';g.fillRect(0,0,240,160)
      g.font='bold 18px sans-serif';g.fillStyle='#21445e'
      g.fillText('PUBLIC REPORT',19,35);g.fillText('Private token',19,87)
      g.fillStyle='#c93534';g.fillRect(150,40,50,60)
      window.sourceBefore=img.toDataURL('image/png')
      const original=await new Promise(ok=>img.toBlob(ok))
      const data=new DataTransfer()
      data.items.add(new File([original],'demo.png',{type:'image/png'}))
      document.querySelector('.shot-board').dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}))
    })
    const dialog=page.getByRole('dialog',{name:'截图标注'})
    await dialog.getByText(/240 × 160 像素/).waitFor()
    assert.ok(await dialog.getByRole('button',{name:'插入笔记'}).isDisabled())
    const canvas=dialog.locator('canvas');await canvas.waitFor()
    const drag=async (x1,y1,x2,y2)=>{
      const r=await canvas.boundingBox()
      await page.mouse.move(r.x+r.width*x1,r.y+r.height*y1);await page.mouse.down()
      await page.mouse.move(r.x+r.width*x2,r.y+r.height*y2,{steps:4})
      await page.mouse.up()
    }
    const pixel=(x,y)=>canvas.evaluate((node,[x,y])=>Array.from(node.getContext('2d').getImageData(x,y,1,1).data),[x,y])
    await dialog.getByRole('button',{name:'马赛克',exact:true}).click()
    await dialog.getByRole('slider',{name:'马赛克粗细'}).fill('32')
    await drag(.60,.18,.90,.68)
    const mosaicA=await pixel(151,40),mosaicB=await pixel(146,43)
    assert.deepEqual(mosaicA,mosaicB,'mosaic yields a solid enlarged cell from averaged pixels')
    assert.notDeepEqual(mosaicA,[203,237,255,255],"mosaic must differ from original across the red bar boundary")
    await dialog.getByRole('button',{name:'实色遮盖'}).click()
    await drag(.06,.39,.56,.60)
    assert.deepEqual(await pixel(36,79),[18,18,18,255])
    await dialog.getByRole('button',{name:'画框'}).click()
    await drag(.05,.04,.60,.29)
    await dialog.getByRole('button',{name:'编号',exact:true}).click()
    await canvas.click({position:{x:150,y:28}})
    await dialog.getByText(/4 项操作/).waitFor()
    await dialog.getByText('键盘输入位置').click()
    await dialog.getByRole('spinbutton',{name:'横坐标'}).fill('208')
    await dialog.getByRole('spinbutton',{name:'纵坐标'}).fill('32')
    await dialog.getByRole('button',{name:'按位置应用'}).click()
    await dialog.getByText(/5 项操作/).waitFor()
    if(process.env.EVIDENCE_DIR)await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'092-screenshot-annotator.png')})
    await dialog.getByRole('button',{name:'裁剪',exact:true}).click()
    await drag(.05,.10,.95,.90)
    await dialog.getByText(/216 × 128 像素/).waitFor()
    await dialog.getByRole('button',{name:'撤销一步'}).click()
    await dialog.getByText(/240 × 160 像素/).waitFor()
    await dialog.getByRole('button',{name:'复制 PNG'}).click()
    await dialog.getByText('已复制标注后的 PNG。').waitFor()
    assert.match(clipboard,/^data:image\/png;base64,/)
    const flat=await page.evaluate(async(copied)=>{
      const decode=data=>new Promise((yes,no)=>{const img=new Image();img.onload=()=>yes(img);img.onerror=no;img.src=data})
      const out=await decode(copied)
      const check=document.createElement('canvas');check.width=out.width;check.height=out.height
      const g=check.getContext('2d');g.drawImage(out,0,0)
      const original=await decode(window.sourceBefore)
      const ori=document.createElement('canvas');ori.width=original.width;ori.height=original.height
      const og=ori.getContext('2d');og.drawImage(original,0,0)
      return {width:out.width,pixel:Array.from(g.getImageData(36,79,1,1).data),original:Array.from(og.getImageData(36,79,1,1).data)}
    },clipboard)
    assert.equal(flat.width,240);assert.deepEqual(flat.pixel,[18,18,18,255]);assert.notDeepEqual(flat.pixel,flat.original)
    await dialog.getByRole('button',{name:'关闭'}).click()
    await page.locator('#tree-files').getByRole('button',{name:'截图.md',exact:true}).click()
    await page.locator('#split').click()
    await page.locator('#source-pane .cm-content').waitFor()
    await page.locator('#source-pane .cm-content').focus()
    await page.keyboard.press('Control+End')
    await openShot()
    await dialog.getByRole('button',{name:'插入笔记'}).click()
    await dialog.waitFor({state:'hidden'})
    await page.locator('#preview img').waitFor()
    await assert.rejects(fs.readdir(path.join(root,'assets')),error=>error.code==='ENOENT')
    await showNoteTools(page);await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByText('✓ 已保存',{exact:true}).waitFor()
    const text=await fs.readFile(path.join(root,'截图.md'),'utf8')
    assert.match(text,/先保留这段正文。/)
    const name=/!\[\]\(assets\/([^\)]+)\)/.exec(text)?.[1]
    assert.ok(name,'save should write a normal relative Markdown image')
    const output=await fs.readFile(path.join(root,'assets',name))
    assert.deepEqual([...output.subarray(0,8)],[137,80,78,71,13,10,26,10])
    assert.equal(output.compare(Buffer.from(clipboard.split(',')[1],'base64')),0,'saved image is the flattened PNG shown to the user')
    assert.deepEqual(failures,[])
    console.log('PASS: screenshot image paste, editor-independent usage, frame, mosaic, flattened cover, numbered callouts, crop/undo, copy PNG and save real relative note attachment.')
  }finally{
    await browser?.close()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    await fs.rm(tmp,{force:true,recursive:true})
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
