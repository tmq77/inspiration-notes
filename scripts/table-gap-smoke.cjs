const {chromium}=require('playwright'),{createServer}=require('node:http')
const {Workspace}=require('../src/workspace.cjs')
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),assert=require('node:assert/strict')
const dist=path.resolve(process.env.APP_DIST||path.join(__dirname,'../dist'))
;(async()=>{
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'notes-visual-compat-')),root=path.join(tmp,'模拟空间')
 const server=createServer(async(req,res)=>{const f=path.resolve(dist,req.url==='/'?'index.html':'.'+req.url)
   if(!f.startsWith(dist+path.sep))return res.writeHead(404).end()
   try{res.setHeader('Content-Type',{'.html':'text/html','.css':'text/css','.js':'text/javascript'}[path.extname(f)]||'application/octet-stream');res.end(await fs.readFile(f))}
   catch{res.writeHead(404).end()}
 })
 let browser
 try{
   await fs.mkdir(root)
   const file=path.join(root,'旅途札记.md')
   const table=(label)=>'| 项目 | 状态 |\n| --- | --- |\n| '+label+' | 完成 |'
   const note='# 旅途札记\n\n'+Array.from({length:40},(_,i)=>'散步记录 '+(i+1)).join('\n\n')+'\n\n'+table('第一张表')+'\n\n'+table('第二张表')+'\n\n---\n\n分割线之后\n\n'+Array.from({length:20},(_,i)=>'夜间散步 '+(i+1)).join('\n\n')+'\n'
   await fs.writeFile(file,note)
   const list=path.join(root,'清单.md')
   const content=table('第一张表')+'\n\n'+table('第二张表')+'\n\n---\n\n# 记录\n\n正文\n'
   await fs.writeFile(list,content)
   await fs.writeFile(path.join(root,'宽表.md'),'# 活动安排\n\n| 区域 | 计划 | 实际 | 费用 | 时间 | 地点 | 路线 | 人数 |\n|---|---|---|---|---|---|---|---|\n| 南区 | 22 | 18 | 78.50 | 09:30 | 江畔书房 | 西桥到渡口 | 6 |\n| 北区 | 18 | 12 | 48.00 | 16:30 | 水上公园 | 码头沿线 | 12 |\n| 东区 | 15 | 11 | 15.00 | 18:00 | 市图书馆 | 旧街市 | 8 |\n\n长表格建议沿行阅读。\n\n## 归档\n\n最后更新于周日。')
   const ws=new Workspace(path.join(tmp,'projects.json'));await ws.add(root)
   await new Promise(r=>server.listen(0,'127.0.0.1',r))
   browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{})
   const page=await browser.newPage({viewport:{width:1360,height:850},reducedMotion:'no-preference'}),errors=[]
   page.on('pageerror',e=>errors.push(e.message))
   await page.exposeFunction('backend',async(method,args)=>{
     try{const value=await ws[method](...args);return {ok:true,value:value}}catch(e){return {ok:false,code:e.code,message:e.message}}
   })
   await page.addInitScript(()=>{
     localStorage.setItem('inspiration.theme.v1',JSON.stringify({version:1,style:'soft',id:'mist',seed:'#42668D'}))
     window.notes=Object.fromEntries(['projects','list','read','save','image'].map(k=>[k,(...args)=>window.backend(k,args)]))
   })
   const url='http://127.0.0.1:'+server.address().port
   await page.goto(url)
   await page.getByRole('button',{name:'旅途札记.md',exact:true}).click()

   const visual=page.locator('#editor .ProseMirror'),tables=visual.locator('table:visible')
   async function checkFrame(table){
     const frame=await table.evaluate(el=>{
       const css=getComputedStyle(el)
       const [head,body]=el.rows
       const line=(cell,edge)=>parseFloat(getComputedStyle(cell)[edge])
       return {
         rounded:parseFloat(css.borderTopLeftRadius)>0&&css.borderCollapse==='separate'&&css.overflow==='hidden',
         outside:line(el,'borderTopWidth')+line(head.cells[0],'borderTopWidth'),
         across:line(head.cells[0],'borderBottomWidth')+line(body.cells[0],'borderTopWidth'),
         down:line(body.cells[0],'borderRightWidth')+line(body.cells[1],'borderLeftWidth'),
         divider:getComputedStyle(body.cells[1]).borderLeftColor
       }
     })
     // Fractional display scaling can make a single border thinner than one CSS pixel.
     assert.ok(frame.rounded&&frame.outside>0&&frame.outside<=1)
     assert.equal(frame.across,frame.outside)
     assert.equal(frame.down,frame.outside)
     assert.notEqual(frame.divider,'rgba(0, 0, 0, 0)','column rules must be visible')
   }
   await tables.nth(1).waitFor()
   await checkFrame(tables.first())
   for(const [i,following] of [[0,'table'],[1,'hr']]){
     await visual.locator('h1').click()
     await tables.nth(i).evaluate(table=>table.scrollIntoView({block:'start'}))
     const {x,y,top,hit,next}=await tables.nth(i).evaluate((table,nextTag)=>{
       const editor=table.closest('.ProseMirror'),pane=editor.closest('.pane')
       const after=[...editor.querySelectorAll(nextTag)].find(node=>node.getBoundingClientRect().width>0&&table.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)
       const start=table.getBoundingClientRect(),end=after.getBoundingClientRect()
       const x=start.left+start.width/2,y=(start.bottom+end.top)/2
       return {x,y,top:pane.scrollTop,hit:document.elementFromPoint(x,y)?.className,next:end.top-start.bottom}
     },following)
     assert.ok(top>600&&next>3,'stable test fixture: scrolled with a visible gap')
     assert.match(hit,/ProseMirror/,"point is outside the two rendered blocks")
     await page.mouse.click(x,y)
     await page.waitForTimeout(100)
     const actual=await visual.evaluate(el=>({
       top:el.closest('.pane').scrollTop,
       caret:getSelection()?.anchorNode?.parentElement?.closest('tr')?.textContent
     }))
     assert.ok(Math.abs(actual.top-top)<2,'clicking table gap must preserve viewport')
     assert.ok(actual.caret?.includes(i?'第二张表':'第一张表'),'clicking the gap puts the caret at the end of the local table')
   }
   await page.locator('#settings-open').click()
   await page.locator('[data-style=sketch]').click()
   await page.locator('#theme-apply').click()
   await page.getByRole('button',{name:'清单.md',exact:true}).click()
   await visual.getByRole('heading',{name:'记录'}).waitFor()
   await checkFrame(tables.first())
   for(const width of [1260,760]){
     await page.setViewportSize({width,height:720})
     const layout=await visual.evaluate(el=>{
       const pane=el.closest('.pane'),paper=el.closest('.paper')
       const [a,b]=[...el.querySelectorAll('table')].filter(t=>t.offsetWidth).map(t=>t.getBoundingClientRect())
       const bounds=pane.getBoundingClientRect(),canvas=getComputedStyle(pane),sheet=getComputedStyle(paper)
       return {top:a.top-bounds.top,gap:b.top-a.bottom,divider:el.querySelector('hr').getBoundingClientRect().top-b.bottom,
         left:a.left-bounds.left,right:bounds.left+pane.clientWidth-a.right,overflow:pane.scrollWidth-pane.clientWidth,
         continuous:canvas.backgroundColor===sheet.backgroundColor&&canvas.backgroundImage===sheet.backgroundImage}
     })
     assert.ok(layout.continuous&&layout.top<=22,'sketch paper meets the toolbar '+JSON.stringify(layout))
     assert.ok(layout.left>=42&&layout.left<=46&&layout.right>=32&&layout.right<=36,'room for controls without a second frame')
     assert.ok(layout.gap>=8&&layout.gap<=16&&layout.divider<=22,'compact table and rule spacing')
     assert.equal(layout.overflow,0)
   }
   await page.locator('#split').click()
   const preview=page.locator('#preview table').first()
   await preview.waitFor()
   await checkFrame(preview)
   await page.locator('#editor-mode').click()
   await page.locator('#visual').click()
   await page.setViewportSize({width:760,height:540})
   await page.getByRole('button',{name:'宽表.md',exact:true}).click()
   await visual.getByRole('heading',{name:'活动安排'}).waitFor()
   const inspectWide=async table=>{
     const info=await table.evaluate(t=>{
       const wrap=t.closest('.table-wrapper,.note-table-scroll'),pane=t.closest('.pane')
       const heading=pane.querySelector('h1'),x=heading.getBoundingClientRect().left
       wrap.scrollLeft=wrap.scrollWidth
       const lines=Array.from(t.rows[1].cells).slice(3,5).map(cell=>{
         const range=document.createRange()
         range.selectNodeContents(cell.querySelector('p')||cell)
         return range.getClientRects().length
       })
       return {lines,local:wrap.scrollLeft>0&&pane.scrollWidth===pane.clientWidth&&x===heading.getBoundingClientRect().left,
         stripes:[1,2].map(i=>getComputedStyle(t.rows[i]).backgroundColor)}
     })
     assert.ok(info.local,'only the table scrolls horizontally')
     assert.deepEqual(info.lines,[1,1],'amount and time stay intact')
     assert.notEqual(...info.stripes)
     return info.stripes
   }
   const stripes=await inspectWide(tables.first())
   await page.locator('#split').click()
   await page.locator('#preview h1').getByText('活动安排').waitFor()
   assert.deepEqual(await inspectWide(preview),stripes)
   const previewTop=await page.locator('#preview-pane').evaluate(async pane=>{
     await document.fonts.ready
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
     return pane.querySelector('h1').getBoundingClientRect().top-pane.querySelector('.paneTitle').getBoundingClientRect().bottom
   })
   assert.ok(previewTop>=0,'opening a wide table in split mode keeps the first heading below the toolbar')
   await page.locator('#editor-mode').click()
   await page.locator('#visual').click()
   const wrap=visual.locator('.table-wrapper').first(),last=wrap.locator('th').last()
   await last.waitFor()
   await wrap.evaluate(async w=>{
     await document.fonts.ready
     w.scrollLeft=w.scrollWidth
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
   })
   const box=await last.boundingBox()
   await page.mouse.move(box.x+box.width-3,box.y+box.height/2)
   await wrap.locator('[data-role="y-line-drag-handle"][data-show=true] .add-button').click({timeout:3000})
   await visual.locator('tr:first-child th:nth-child(9)').waitFor()
   const local=async()=>wrap.evaluate(w=>{
     const pane=w.closest('.pane'),cell=w.querySelector('th:last-child')
     const a=cell.getBoundingClientRect(),b=w.getBoundingClientRect()
     return {focus:cell.contains(getSelection().focusNode),visible:a.left>=b.left-1&&a.right<=b.right+1,
       overflow:pane.scrollWidth-pane.clientWidth}
   })
   assert.deepEqual(await local(),{focus:true,visible:true,overflow:0})
   const text='12'.repeat(25)
   await page.keyboard.type(text)
   assert.equal(await last.textContent(),text)
   await wrap.evaluate(w=>w.scrollLeft=0)
   await page.keyboard.press('End')
   assert.equal((await local()).overflow,0,'offscreen caret cannot stretch the document')
   await page.keyboard.type('a')
   assert.equal(await last.textContent(),text+'a')
   assert.ok(await wrap.evaluate(w=>w.scrollLeft>0))
   assert.deepEqual(await local(),{focus:true,visible:true,overflow:0})
   await last.hover()
   const handle=visual.locator('[data-role="col-drag-handle"]')
   await handle.click({timeout:3000})
   const menu=handle.locator('.button-group[data-show=true]')
   await menu.waitFor({timeout:3000})
   await page.waitForFunction(()=>{
     const el=document.querySelector('.milkdown-table-block [data-role="col-drag-handle"] .button-group[data-show=true]')
     return el&&el.getBoundingClientRect().right<=el.closest('.milkdown-table-block').getBoundingClientRect().right+1
   },undefined,{timeout:3000})
   assert.equal((await local()).overflow,0,'last column tools must not enlarge the document')
   // Leaving a whole-column selection must not scroll the clicked cell off screen.
   await last.click()
   const inView=async(row,column)=>page.waitForFunction(([row,column])=>{
     const cell=document.querySelector('.table-wrapper table.children')?.rows[row]?.cells[column]
     if(!cell?.contains(getSelection().focusNode)||cell.classList.contains('selectedCell'))return false
     const a=cell.getBoundingClientRect(),b=cell.closest('.table-wrapper').getBoundingClientRect()
     return a.left>=b.left-1&&a.right<=b.right+1
   },[row,column],{timeout:3000})
   await inView(0,8)
   await page.setViewportSize({width:1320,height:800})
   await page.waitForFunction(()=>{const w=document.querySelector('.table-wrapper');return w.clientWidth===w.scrollWidth})
   await page.setViewportSize({width:760,height:540})
   await inView(0,8)
   await page.keyboard.press('Tab')
   await inView(1,0)
   await page.keyboard.press('Shift+Tab')
   await inView(0,8)
   const rows=wrap.locator('table.children tr')
   const body=rows.nth(1).locator('td').last()
   await body.click()
   await inView(1,8)
   const rowHandle=visual.locator('[data-role="row-drag-handle"]')
   await body.hover()
   await rowHandle.waitFor()
   const rowBox=await rowHandle.boundingBox(),port=await wrap.boundingBox()
   assert.ok(Math.abs(rowBox.x+rowBox.width/2-port.x)<2,'row handle stays on the visible table edge')
   await rowHandle.click({timeout:3000})
   await rowHandle.locator('.button-group[data-show=true]').waitFor({timeout:3000})
   assert.ok(await wrap.evaluate(w=>w.scrollLeft>0),'opening the row menu keeps the same columns in view')
   await body.click()
   await inView(1,8)
   const end=await body.evaluate(el=>el.getBoundingClientRect().toJSON())
   await page.mouse.move(end.x+end.width/2,end.y+end.height-3)
   await wrap.locator('[data-role="x-line-drag-handle"][data-show=true] .add-button').click({timeout:3000})
   await page.keyboard.type('R19')
   await inView(2,8)
   assert.equal(await rows.nth(2).locator('td').last().textContent(),'R19')
   assert.equal(await body.textContent(),'')
   await page.keyboard.press('Control+z')
   await inView(2,8)
   assert.equal(await rows.nth(2).locator('td').last().textContent(),'')
   await page.keyboard.press('Control+z')
   await inView(1,8)
   assert.equal(await rows.count(),4)
   assert.equal(await wrap.locator('.selectedCell').count(),0)
   await page.keyboard.press('Control+Shift+z')
   await inView(2,8)
   await page.keyboard.press('Control+Shift+z')
   assert.equal(await rows.nth(2).locator('td').last().textContent(),'R19')
   assert.equal((await local()).overflow,0)
   // A column menu must remain reachable even close to the fixed title bar.
   await page.mouse.move(20,20)
   await wrap.evaluate(w=>{
     const p=w.closest('.pane')
     p.scrollTop+=w.getBoundingClientRect().top-p.getBoundingClientRect().top-30
   })
   await last.hover()
   await handle.click({timeout:3000})
   await menu.waitFor({timeout:3000})
   await page.waitForFunction(()=>{
     const el=document.querySelector('[data-role="col-drag-handle"] .button-group[data-show=true]')
     if(!el)return false
     const pane=el.closest('.pane').getBoundingClientRect(),box=el.getBoundingClientRect()
     return box.top>=pane.top&&box.bottom<=pane.bottom&&box.left>=pane.left&&box.right<=pane.right
   },undefined,{timeout:3000})
   assert.equal(await fs.readFile(list,'utf8'),content)
   assert.deepEqual(errors,[])
   assert.equal(await fs.readFile(file,'utf8'),note)
   console.log('PASS table gaps preserve viewport and local caret, sketch canvas and table spacing fit both window sizes')
 }finally{await browser?.close();await new Promise(r=>server.close(r));await fs.rm(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
