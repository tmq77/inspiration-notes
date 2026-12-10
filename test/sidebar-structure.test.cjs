const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const path=require('node:path')
const test=require('node:test')

test('global tools are in the top header, not scattered across the sidebar',()=>{
  const page=readFileSync(path.join(__dirname,'../index.html'),'utf8')
  assert.doesNotMatch(page,/class="app-header"|id="side-tools-panel"|id="side-tools-trigger"/)
  assert.doesNotMatch(page,/id="brandmark"|id="history-(?:back|forward)"|<h2>文件<\/h2>/)
})
