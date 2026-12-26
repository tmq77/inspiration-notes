const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {registerExportActions}=require('../src/export-actions.cjs')
const html='<!doctype html><html><head><meta charset="utf-8"></head><body><p>完整内容</p></body></html>'
async function scenario(t,picked,print){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'notes-export-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const map=new Map(),calls=[]
  registerExportActions((name,fn)=>map.set(name,fn),{
    choose:async options=>{calls.push(options);return picked?path.join(dir,picked):null},
    printPdf:print|| (async document=>{assert.equal(document,html);return Buffer.from('%PDF-1.7\n假 PDF 测试产物')}),
    writeImage:data=>calls.push(data)
  })
  return {dir,calls,save:map.get('exportDocument'),copy:map.get('copyPlotImage')}
}
test('PDF and HTML use selector, save only matching extensions and deliver complete bytes',async t=>{
  const basic=await scenario(t,'结果.HTML')
  assert.equal((await basic.save('html','原文.md',html)).name,'结果.HTML')
  assert.deepEqual(basic.calls[0].filters[0].extensions,['html'])
  assert.equal(await fs.readFile(path.join(basic.dir,'结果.HTML'),'utf8'),html)
  const pdf=await scenario(t,'结果')
  await pdf.save('pdf','原文.md',html)
  assert.match(await fs.readFile(path.join(pdf.dir,'结果.pdf'),'utf8'),/^%PDF-1.7/)
})
test('font embedding rejects unknown or oversized requests before the save dialog',async t=>{
  const s=await scenario(t,null)
  for(const plan of [{families:['../unlisted.ttf'],text:'x'},{families:['Inspiration Song'],text:'x'.repeat(262145)},{families:['Inspiration Mono','Inspiration Mono'],text:'x'}]){
    await assert.rejects(s.save('html','标题',html,plan),{code:'INVALID'})
  }
  assert.equal(s.calls.length,0)
  assert.equal(await s.save('html','标题',html,{families:['Inspiration Song'],text:'字'}),null)
})
test('save cancellation and wrong extension never alter the original Markdown',async t=>{
  const c=await scenario(t,null,()=>{assert.fail('do not print after cancel')})
  assert.equal(await c.save('pdf','原文.md',html),null)
  assert.deepEqual(await fs.readdir(c.dir),[])
  const w=await scenario(t,'原文.md')
  const source=path.join(w.dir,'原文.md');await fs.writeFile(source,'# 原文')
  await assert.rejects(w.save('html','原文.md',html),{code:'INVALID'})
  assert.equal(await fs.readFile(source,'utf8'),'# 原文')
})
test('a new external destination created while producing PDF is not replaced',async t=>{
  let loc
  const m=await scenario(t,'结果.pdf',async()=>{await fs.writeFile(loc,'外部写入');return Buffer.from('%PDF-1.7')})
  loc=path.join(m.dir,'结果.pdf')
  await assert.rejects(m.save('pdf','原文.md',html),{code:'EEXIST'})
  assert.equal(await fs.readFile(loc,'utf8'),'外部写入')
  assert.deepEqual(await fs.readdir(m.dir),['结果.pdf'])
})
test('accepts only versioned export types and PNG data URLs for the image action',async t=>{
  const m=await scenario(t,'结果.pdf')
  await assert.rejects(m.save('docx','原文.md',html),{code:'INVALID'})
  await assert.rejects(m.copy('data:image/svg+xml;base64,aGVsbG8='),{code:'INVALID'})
  const valid='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg=='
  await m.copy(valid)
  assert.equal(m.calls.at(-1),valid)
})
