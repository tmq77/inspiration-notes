const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {crc32,deflateSync}=require('node:zlib')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {Workspace}=require('../src/workspace.cjs')
const {readBookmarks,writeBookmarks}=require('../src/portable-bookmarks.cjs')

function landscape(){
  const width=600,height=278, stride=width*3+1
  const bytes=Buffer.alloc(height*stride)
  const hex=str=>[0,2,4].map(i=>parseInt(str.slice(i,i+2),16))
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*Math.min(1,Math.max(0,t)))
  const sky=hex('c4d3d9'),glow=hex('fff2cc')
  const colors=['a7aeb7','839ca4','597c84','345e60','21484a'].map(hex)
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=x/width,v=y/height
    let color=mix(sky,glow,.42+v*.72-Math.hypot((u-.73)*2,v-.28)*.38)
    if(Math.hypot((u-.73)*width,(v-.27)*height)<24)color=glow
    for(let i=0;i<colors.length;i++){
      const ridge=.47+i*.101+.061*Math.sin(u*(14-i*.5)+i*.67)+.043*Math.sin(26*u-i*.78)+.021*Math.cos(38*u+i*.8)
      if(v>ridge)color=mix(colors[i],mix(sky,colors[i],.38),Math.min(.24, (v-ridge)*.45))
    }
    const texture=((x*13+y*7)^(x*y*11))%7-3
    for(let j=0;j<3;j++)bytes[y*stride+1+x*3+j]=Math.max(0,Math.min(255,color[j]+texture))
  }
  const segment=(name,data)=>{
    const chunk=Buffer.alloc(12+data.length)
    chunk.writeUInt32BE(data.length)
    chunk.write(name,4)
    data.copy(chunk,8)
    chunk.writeUInt32BE(crc32(chunk.subarray(4,8+data.length)),8+data.length)
    return chunk
  }
  const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=2
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),segment('IHDR',header),segment('IDAT',deflateSync(bytes)),segment('IEND',Buffer.alloc(0))])
}

;(async()=>{
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-reference-app-'))
  const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
  const server=createServer(async(req,res)=>{
    const route=new URL(req.url,'http://localhost').pathname
    const file=path.resolve(dist,route==='/'?'index.html':'.'+route)
    if(!file.startsWith(dist+path.sep)){res.writeHead(404).end();return}
    try{
      res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2'}[path.extname(file)]||'application/octet-stream')
      res.end(await fs.readFile(file))
    }catch{res.writeHead(404).end()}
  })
  let browser
  try{
    const root=path.join(temp,'山海手账')
    await fs.mkdir(path.join(root,'assets'),{recursive:true})
    const editable=path.join(root,'周末行记.md'),reference=path.join(root,'山间札记.md')
    const saved='# 周末行记\n\n> 把周末留给风、山和散步。\n\n## 清晨出发\n\n山路还带着夜里的潮气。我们沿着石阶慢慢走，听见竹叶落下的声音。\n\n- 早点出发，避开山口的人群。\n- 带上热茶，在观景台歇一会儿。\n\n## 回程\n\n把路线和下次想走的支路记下来。\n'
    await fs.writeFile(editable,saved)
    const refText='# 山间札记\n\n去年走过的那条小径，入口在茶园背后。\n\n![雾中的山色](./assets/山色.png)\n\n## 从茶园到观景台\n\n经过两段石阶，约三十分钟。日落前的山谷最安静。\n\n## 下次想看\n\n从茶园沿石墙往东，找一找那处旧水渠。\n\n'+Array.from({length:15},(_,i)=>'## 路线记号 '+(i+1)+'\n\n转弯处有一块浅灰色路标。\n\n').join('')+
      '| 地点 | 天气 |\n| --- | --- |\n| 茶园 | 晴 |\n'
    await fs.writeFile(reference,refText)
    await fs.writeFile(path.join(root,'低云.md'),'# 山脚的低云\n\n早点出发。\n')
    await fs.writeFile(path.join(root,'assets','山色.png'),landscape())
    const ws=new Workspace(path.join(temp,'projects.json'));const project=await ws.add(root)
    const {bookmarkAnchor}=await import('../src/in-note-bookmarks-model.mjs')
    await writeBookmarks(ws,project.id,'周末行记.md',null,[{id:'draft-note-start',name:'清晨出发',kind:'split',anchor:bookmarkAnchor(saved,saved.indexOf('清晨出发'))}])
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
    const page=await browser.newPage({viewport:{width:1390,height:860},reducedMotion:'reduce'})
    page.setDefaultTimeout(6000)
    const errors=[]
    page.on('pageerror',error=>errors.push(error.message))
    await page.exposeFunction('notesSmoke',async(key,args)=>{
      try{
        const value=await (key==='bookmarkRead'?readBookmarks(ws,...args):ws[key](...args))
        return {ok:true,value:key==='projects'&&process.env.SIDE_REFERENCE_SCREENSHOT?value.map(row=>({...row,root:'D:/Notes/山海手账'})):value}
      }
      catch(error){return {ok:false,code:error.code,message:error.message}}
    })
    await page.addInitScript(()=>{
      window.notes=Object.fromEntries(['projects','list','read','save','image','notePaths','bookmarkRead'].map(key=>[key,(...args)=>window.notesSmoke(key,args)]))
    })
    await page.goto('http://127.0.0.1:'+server.address().port)
    const tree=page.locator('#tree-files')
    const pm=page.locator('#editor .ProseMirror')
    const pane=page.getByRole('complementary',{name:'并排参考'})
    const selectNote=name=>tree.getByRole('button',{name:name+'.md',exact:true}).click()
    await selectNote('山间札记')
    await pm.getByRole('heading',{name:'山间札记',exact:true}).waitFor()
    await selectNote('周末行记')
    await pm.getByRole('heading',{name:'周末行记'}).waitFor()
    const current=await pm.elementHandle()
    const mainText=pm.getByText('把路线和下次想走的支路记下来。',{exact:true})
    await mainText.click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 也别忘了带相机。')
    await page.locator('#status[data-dirty=true]').waitFor()
    await page.locator('#tabs .tab-open').filter({hasText:'山间札记'}).click({button:'right'})
    const showReference=()=>page.locator('#tree-menu').getByText('并排参考',{exact:true}).click()
    await showReference()
    await pane.getByRole('heading',{name:'山间札记'}).waitFor()
    await page.waitForFunction(()=>document.querySelector('.side-reference img')?.naturalWidth===600)
    assert.equal(await pane.getByRole('img',{name:'雾中的山色'}).count(),1)
    assert.ok(await pane.locator('table').evaluate(t=>{
      const css=getComputedStyle(t),frame=t.getBoundingClientRect(),row=t.rows[0].getBoundingClientRect()
      return Math.abs(frame.right-parseFloat(css.borderRightWidth)-row.right)<.5&&
        Math.abs(frame.left+parseFloat(css.borderLeftWidth)-row.left)<.5
    }),
      'a short table frame ends at the last column')
    assert.equal(await pane.locator('[contenteditable=true]').count(),0)
    const referenceBox=await pane.boundingBox()
    const rail=page.getByRole('navigation',{name:'页边书签'})
    await rail.waitFor()
    const bookmarksBox=await rail.boundingBox()
    assert.ok(bookmarksBox.x+bookmarksBox.width<=referenceBox.x,'the active note bookmark rail never overlays the read-only reference')
    await pm.getByText('山路还带着夜里的潮气。我们沿着石阶慢慢走，听见竹叶落下的声音。',{exact:true}).hover()
    const quick=page.getByRole('button',{name:'添加页边书签'})
    await quick.waitFor()
    const quickBox=await quick.boundingBox()
    assert.ok(quickBox.x+quickBox.width<=referenceBox.x,'hover bookmark control never overlays the reference')

    assert.ok(await pm.evaluate((el,existing)=>el===existing,current),'opening reference does not remount active editor')
    assert.match(await pm.textContent(),/也别忘了带相机/)
    assert.equal(await fs.readFile(editable,'utf8'),saved,'active note remains a draft')
    assert.equal(await fs.readFile(reference,'utf8'),refText)
    if(process.env.SIDE_REFERENCE_SCREENSHOT){
      await pm.getByRole('heading',{name:'周末行记'}).evaluate(node=>node.closest('.pane').scrollTop=0)
      await page.evaluate(()=>{document.activeElement.blur();getSelection()?.removeAllRanges()})
      await page.mouse.move(177,18)
      await quick.waitFor({state:'hidden'})
      await page.screenshot({path:process.env.SIDE_REFERENCE_SCREENSHOT,animations:'disabled'})
    }
    const checkFind=async docked=>{
      const editor=page.locator('#editor'),outline=page.locator('#outline')
      const initial=await editor.boundingBox()
      await page.locator('#outline-toggle').click()
      await outline.waitFor()
      if(docked){
        const e=await editor.boundingBox(),o=await outline.boundingBox(),r=await pane.boundingBox()
        assert.ok(e.x+e.width<=o.x+1&&o.x+o.width<=r.x+1,'outline has its own column')
      }
      await page.keyboard.press('Control+f')
      await page.locator('#find-query').waitFor()
      for(const expand of [false,true]){
        if(expand)await page.locator('[aria-controls=find-replace-controls]').click()
        const bar=await page.locator('#find-bar').boundingBox()
        assert.ok(bar.y+bar.height<=(await editor.boundingBox()).y+1)
        for(const id of ['outline-close','find-close']){
          assert.ok(await page.locator('#'+id).evaluate(b=>{
            const r=b.getBoundingClientRect()
            return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
          }),id+' can be clicked')
        }
      }
      await page.locator('#outline-close').click()
      await page.locator('#find-close').click()
      assert.deepEqual(await editor.boundingBox(),initial)
    }
    await checkFind(true)
    const before=await pm.evaluate(el=>el.closest('.pane').scrollTop)
    const scrolled=await pane.locator('.side-reference-scroll').evaluate(el=>{el.scrollTop=210;return el.scrollTop})
    assert.ok(scrolled>=200)
    assert.equal(await pm.evaluate(el=>el.closest('.pane').scrollTop),before)
    await page.setViewportSize({width:990,height:690})
    await checkFind(false)
    const stacked=await pane.boundingBox(), editorBounds=await page.locator('#editor').boundingBox(), stackedRail=await rail.boundingBox()
    assert.ok(stacked.y>=editorBounds.y+editorBounds.height-1&&stackedRail.y+stackedRail.height<=stacked.y,'when stacked, bookmark tools remain inside the editor row')
    assert.ok(await pane.locator('.side-reference-title').isVisible())
    assert.ok(await pane.locator('article > h1').isHidden(),'重复的首标题不占用窄屏正文空间')
    await pane.getByRole('button',{name:'关闭并排参考'}).focus()
    await page.keyboard.press('Escape')
    await pane.waitFor({state:'hidden'})
    assert.ok(await pm.evaluate((el,existing)=>el===existing,current))
    assert.match(await pm.textContent(),/也别忘了带相机/)
    await tree.getByRole('button',{name:'低云.md',exact:true}).click({button:'right'})
    await showReference()
    await pane.getByRole('heading',{name:'山脚的低云'}).waitFor()
    assert.equal(await page.locator('#tabs .tab-open').count(),2,'参考未打开的文件不创建编辑标签')
    await pane.getByRole('button',{name:'关闭并排参考'}).click()
    await page.setViewportSize({width:1390,height:860})

    await selectNote('山间札记')
    await pm.getByText('去年走过的那条小径，入口在茶园背后。',{exact:true}).click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 约在周四。')
    await selectNote('周末行记')
    await pm.getByRole('heading',{name:'周末行记'}).waitFor()
    await tree.getByRole('button',{name:'山间札记.md',exact:true}).click({button:'right'})
    await showReference()
    await pane.getByText(/上次保存版.*有新草稿/).waitFor()
    assert.doesNotMatch(await pane.innerText(),/约在周四/)
    await page.waitForFunction(()=>document.querySelector('.side-reference img')?.naturalWidth===600)
    const scroll=pane.locator('.side-reference-scroll')
    await scroll.evaluate(el=>{el.scrollTop=630})
    await page.locator('#more-note-tools').click()
    await page.locator('#save-all').click()
    await pane.getByText(/约在周四/).waitFor()
    await pane.getByText('上次保存版',{exact:true}).waitFor()
    await page.waitForFunction(()=>document.querySelector('.side-reference img')?.naturalWidth===600)
    assert.equal(await scroll.evaluate(el=>el.scrollTop),630,'图片加载完毕后仍保留参考栏滚动位置')
    assert.match(await fs.readFile(reference,'utf8'),/约在周四/)
    await selectNote('山间札记')
    await pm.getByText(/约在周四/).click()
    await page.keyboard.press('End')
    await page.keyboard.insertText(' 带相机。')
    await pane.getByText(/有新草稿/).waitFor()
    const bottom=await scroll.evaluate(el=>{el.scrollTop=el.scrollHeight;return el.scrollTop})
    await page.keyboard.press('Control+s')
    await pane.getByText(/带相机/).waitFor()
    await pane.getByText('上次保存版',{exact:true}).waitFor()
    await page.waitForFunction(()=>document.querySelector('.side-reference img')?.naturalWidth===600)
    assert.equal(await scroll.evaluate(el=>el.scrollTop),bottom,'图片尚未加载时浏览器可能暂时到不了原位置')
    assert.deepEqual(errors,[])
    console.log('PASS: actual app tab opens independent reference with project image, unsaved active note and position retained.')
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await fs.rm(temp,{recursive:true,force:true})}
})().catch(error=>{console.error(error);process.exitCode=1})
