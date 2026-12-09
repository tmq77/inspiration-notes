const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

;(async()=>{
  const {createServer}=await import('vite')
  const root=path.resolve(__dirname,'..')
  const server=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0}})
  let browser
  try{
    await server.listen()
    const port=server.httpServer.address().port
    browser=await chromium.launch(process.env.CHROMIUM_PATH
      ?{executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu']}:{} )
    const page=await browser.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/fixture-reference',route=>route.fulfill({
      contentType:'text/html;charset=utf-8',body:'<!doctype html><meta charset=utf-8><article id="paper"></article>'
    }))
    await page.goto('http://127.0.0.1:'+port+'/fixture-reference')
    await page.evaluate(async()=>{
      const {createTransclusions,makeTransclusion}=await import('/src/note-transclusion.mjs')
      const root=document.querySelector('#paper'),from='周报.md',to='来源/会记.md'
      const id='section-18ca09',marker=makeTransclusion(from,to,id)
      const makeRoot=()=>{
        const p=document.createElement('p'),a=document.createElement('a')
        a.href=marker.match(/\]\((.*?) /)[1];a.title='inspiration:include';a.textContent='引用正文'
        p.append(a);root.replaceChildren(p)
      }
      const source=text=>'<a id="'+id+'"></a>\n\n## 正确的小节\n\n'+text
      const incoming=source('实时内容\n\n![可用图片](./图.png)')
      const calls=[]
      let current=incoming,requested=0,pending
      const view=createTransclusions({
        read(file){
          if(file!==to)throw Error('Unexpected target')
          requested++
          if(pending){const result=pending;pending=null;return result}
          return Promise.resolve(current)
        },
        render(body,text,context,r){
          if(context!==from||r.to!==to)throw Error('Bad source context')
          const heading=document.createElement('h2');heading.id='possible-duplicate'
          heading.dataset.noteHeading='可能冲突';heading.textContent=text.split('\n')[0]
          const content=document.createElement('p');content.textContent=text
          body.append(heading,content)
        },
        open:r=>calls.push(['open',r.to,r.id]),
        repair:r=>calls.push(['repair',r.reason,r.start,r.end,r.raw]),
        replace:(r,next)=>calls.push(['replace',r.raw,next])
      })
      const draw=(interactive=true)=>view.decorate(root,{from,text:marker,interactive})
      window.refFixture={root,view,marker,source,calls,setCurrent:t=>{current=t},draw,makeRoot,
        getRequested:()=>requested,setPending:p=>{pending=p}}
      makeRoot()
    })
    await page.evaluate(()=>window.refFixture.draw())
    const card=page.locator('section.note-transclusion')
    await card.getByRole('heading',{name:'## 正确的小节',exact:true}).waitFor()
    assert.equal(await card.locator('[id],[data-note-heading]').count(),0)
    assert.match(await card.innerText(),/来源\/%E5%9B%BE\.png|%E6%9D%A5%E6%BA%90\/%E5%9B%BE\.png/)
    await card.getByRole('link',{name:/来源/}).click()
    await card.getByRole('button',{name:'转为静态摘录',exact:true}).click()
    const calls=await page.evaluate(()=>window.refFixture.calls)
    assert.equal(calls[0][0],'open')
    assert.match(calls[1][1],/inspiration:include/)
    assert.doesNotMatch(calls[1][2],/inspiration:include/)
    assert.match(calls[1][2],/\[来源\]/)
    await page.evaluate(async()=>{
      const a=window.refFixture
      a.setCurrent(a.source('来源更新了'))
      await a.draw(false)
    })
    assert.match(await card.innerText(),/来源更新了/)
    assert.equal(await card.getByRole('button').count(),0)
    await page.evaluate(async()=>{
      const a=window.refFixture
      a.setCurrent(a.source('错误章节').replace('section-18ca09','section-b9a002'))
      await a.draw()
    })
    assert.match(await card.innerText(),/固定锚点不存在/)
    await card.getByRole('button',{name:'重新定位'}).click()
    const repair=await page.evaluate(()=>window.refFixture.calls.at(-1))
    assert.deepEqual(repair.slice(0,3),['repair','anchor',0])
    assert.equal(repair[3],repair[4].length)
    // When a slow older read completes after a newer render, it must not paint.
    await page.evaluate(async()=>{
      const a=window.refFixture
      let release
      a.setPending(new Promise(resolve=>{release=resolve}))
      const older=a.draw()
      await Promise.resolve()
      a.setCurrent(a.source('最后一次刷新'))
      await a.draw()
      release(a.source('陈旧结果不应显示'))
      await older
    })
    assert.match(await card.innerText(),/最后一次刷新/)
    assert.doesNotMatch(await card.innerText(),/陈旧结果/)
    assert.deepEqual(errors,[])
    console.log('PASS: dynamic section card resolves in place, opens source, requests repair, snapshots, read-only actions, removes cloned anchors, and rejects stale results.')
  }finally{
    if(browser)await browser.close()
    await server.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
