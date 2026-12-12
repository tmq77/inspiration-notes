const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {Workspace}=require('../src/workspace.cjs')
const {readProperties,writeProperties,registerNoteProperties}=require('../src/note-properties.cjs')

test('properties use ordinary YAML and retain all unrelated bytes and comments',async()=>{
  const body='# 正文\n\n第一行\r\n第二行\r尾'
  const original='\ufeff---\r\n# 笔记属性\nstatus: 开始  # 评论\r\ndate: 2026-01-01\r\npriority: 2\r\nnotes: |\r\n  下方文字\r\ntags: # 列表\n  - 初版 # 留住我\r\n...\r\n'+body
  const asked={date:'2028-02-29',status:'完成 # 仍为值',tags:['中文','Dev Ops']}
  const actual=writeProperties(original,asked)
  assert.ok(actual.startsWith('\ufeff---\r\n# 笔记属性\n'))
  assert.ok(actual.endsWith('...\r\n'+body))
  assert.ok(actual.includes('priority: 2\r\nnotes: |\r\n  下方文字\r\n'))
  assert.ok(actual.includes('status: "完成 # 仍为值"  # 评论\r\n'))
  assert.ok(actual.includes('tags: ["中文", "Dev Ops"] # 列表\n  # 留住我\r\n'))
  assert.deepEqual(readProperties(actual),asked)
  const {readNoteTags}=await import('../src/note-tags-model.mjs')
  assert.deepEqual(readNoteTags(actual),{tags:asked.tags,error:null})
  assert.equal(writeProperties(actual,asked),actual)
  assert.ok(readNoteTags('---\ncustom: !special value\ntags: [a]\n---\n').error)
  const quoted=writeProperties('---\n"tags" : [old]\n---\n# 一页',asked)
  assert.deepEqual(readNoteTags(quoted),{tags:asked.tags,error:null})
  assert.match(quoted,/^"tags" : /m)
})

test('adds front matter only when needed, without changing the original body',()=>{
  const body='\ufeff# A\r# B\n尾'
  assert.equal(writeProperties(body,{date:'',status:'',tags:[]}),body)
  const next=writeProperties(body,{date:'',status:'完成',tags:['研发']})
  assert.equal(next,'\ufeff---\rstatus: "完成"\rtags: ["研发"]\r---\r'+body.slice(1))
})

test('rejects unsafe YAML and invalid values rather than rewriting unexpected shapes',()=>{
  const values={date:'2026-01-01',status:'完成',tags:[]}
  for(const doc of ['---\na: &root name\nb: *root\n---\n','---\nstatus: a\nstatus: b\n---\n',
    '---\n{ status: pending }\n---\n','---\nstatus: >\n  pending\n---\n','---\nstatus: [x]\n---\n',
    '---\ntags: [1]\n---\n','---\nstatus: pending\n','---\n!mytag foo\n---\n']){
    assert.throws(()=>writeProperties(doc,values),{code:'UNSUPPORTED'})
  }
  assert.throws(()=>writeProperties('# N',{...values,date:'2026-02-29'}),{code:'INVALID'})
  assert.throws(()=>writeProperties('# N',{...values,tags:['a\nb']}),{code:'INVALID'})
})

test('read/write keeps mixed newlines byte-for-byte outside properties and refuses stale and aliased targets',async(t)=>{
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-props99-'))
  t.after(()=>fs.rm(tmp,{recursive:true,force:true}))
  const folder=path.join(tmp,'project');await fs.mkdir(folder)
  const note=path.join(folder,'Note.md')
  const original='\ufeff---\r\nstatus: 草稿 # 标签\n---\r\n# 正文\n另存的内容\r\n'
  const values={date:'',status:'完成',tags:[]}
  await fs.writeFile(note,original)
  const ws=new Workspace(path.join(tmp,'settings.json')), project=await ws.add(folder)
  const handlers={};registerNoteProperties((key,fn)=>handlers[key]=fn,{workspace:ws})
  const read=()=>handlers['note-properties:read'](project.id,'Note.md')
  const write=(base,data=values)=>handlers['note-properties:write'](project.id,'Note.md',base,data)
  const initial=await read();assert.equal(initial.version,(await ws.read(project.id,'Note.md')).version)
  assert.deepEqual(initial.properties,{date:'',status:'草稿',tags:[]})
  await fs.rename(note,path.join(folder,'原笔记.md'))
  await fs.writeFile(note,original)
  await assert.rejects(handlers['note-properties:write'](project.id,'Note.md',initial.version,values,initial.identity),{code:'CONFLICT'})
  assert.equal(await fs.readFile(note,'utf8'),original)
  const first=await write(initial.version);assert.equal(first.changed,true)
  assert.equal(first.version,(await ws.read(project.id,'Note.md')).version)
  assert.equal(await fs.readFile(note,'utf8'),original.replace('草稿','"完成"'))
  const noop=await write(first.version);assert.deepEqual(noop,{version:first.version,changed:false})
  await fs.appendFile(note,'外部修改\n')
  await assert.rejects(()=>write(first.version),{code:'CONFLICT'})
  assert.match(await fs.readFile(note,'utf8'),/外部修改/)
  if(process.platform!=='win32'){
    await fs.link(note,path.join(folder,'Hardlink.md'))
    await assert.rejects(read,{code:'INVALID'})
  }
})
