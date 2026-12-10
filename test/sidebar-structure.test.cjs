const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const path=require('node:path')
const test=require('node:test')

test('global tools are in the top header, not scattered across the sidebar',()=>{
  const page=readFileSync(path.join(__dirname,'../index.html'),'utf8')
  const chrome=page.match(/<header class="app-header"[^>]*>([\s\S]*?)<\/header>/)?.[1]
  const sidebar=page.match(/<aside class="sidebar"[^>]*>([\s\S]*?)<\/aside>/)?.[1]
  assert.ok(chrome);assert.ok(sidebar)
  for(const id of ['intake-trigger','note-tags-trigger','reader-recent','quick-trigger','tool-table','tool-screenshot','template-open','folder','note']){
    assert.ok(chrome.includes('id="'+id+'"'),id)
    assert.ok(!sidebar.includes('id="'+id+'"'),id)
  }
  assert.doesNotMatch(page, /id="brandmark"|id="history-(?:back|forward)"|<h2>文件<\/h2>/)
})
