import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import MarkdownIt from 'markdown-it'
import {Workspace} from '../src/workspace.cjs'
import {expandTemplate,builtInTemplates} from '../src/templates-model.mjs'

async function fixture(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-template-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const aPath=path.join(root,'A'),bPath=path.join(root,'B')
  await fs.mkdir(aPath);await fs.mkdir(bPath);await fs.mkdir(path.join(aPath,'日记'))
  const ws=new Workspace(path.join(root,'settings.json'))
  const a=(await ws.add(aPath)).id,b=(await ws.add(bPath)).id
  return {root,aPath,bPath,ws,a,b}
}
test('project templates are portable plain Markdown and not accessible as notes',async t=>{
  const {ws,a,b,aPath,bPath}=await fixture(t)
  assert.deepEqual(await ws.templateList(a),[])
  await assert.rejects(fs.access(path.join(aPath,'.inspiration')),{code:'ENOENT'})
  const tpl=await ws.templateSave(a,null,null,'周记','# {{标题}}')
  assert.equal(await fs.readFile(path.join(aPath,'.inspiration/templates/周记.md'),'utf8'),'# {{标题}}')
  assert.deepEqual(await ws.templateList(a),['周记.md'])
  assert.deepEqual(await ws.templateList(b),[])
  await fs.cp(path.join(aPath,'.inspiration'),path.join(bPath,'.inspiration'),{recursive:true})
  assert.equal((await ws.templateRead(b,'周记.md')).version,tpl.version)
  assert.deepEqual((await ws.notePaths(a)).paths,[])
  await assert.rejects(ws.read(a,'.inspiration/templates/周记.md'),{code:'INVALID'})
  await assert.rejects(ws.noteFromTemplate(a,'.inspiration/templates','额外','# 不写入'),{code:'INVALID'})
  await assert.rejects(ws.templateRead(a,'../周记.md'),{code:'INVALID'})
})
test('template editing handles old version conflicts and safe renaming without replacement',async t=>{
  const {ws,a,aPath}=await fixture(t)
  const tpl=await ws.templateSave(a,null,null,'摘录','旧')
  await ws.templateSave(a,null,null,'冲突','不要覆盖')
  await assert.rejects(ws.templateSave(a,tpl.name,tpl.version,'冲突','新'),{code:'EEXIST'})
  assert.equal((await ws.templateRead(a,tpl.name)).text,'旧')
  assert.equal((await ws.templateRead(a,'冲突.md')).text,'不要覆盖')
  const file=path.join(aPath,'.inspiration/templates/摘录.md')
  await fs.writeFile(file,'外部内容')
  await assert.rejects(ws.templateSave(a,tpl.name,tpl.version,'摘录','新'),{code:'CONFLICT'})
  const external=await ws.templateRead(a,tpl.name)
  const saved=await ws.templateSave(a,external.name,external.version,'读书笔记','新内容')
  assert.equal(saved.name,'读书笔记.md')
  await assert.rejects(fs.access(file),{code:'ENOENT'})
  assert.equal((await ws.templateRead(a,saved.name)).text,'新内容')
})
test('template creation commits only to requested folder and never overwrites',async t=>{
  const {ws,a,aPath}=await fixture(t)
  const pathToNote=await ws.noteFromTemplate(a,'日记','今天.md','# 今天')
  assert.equal(pathToNote,'日记/今天.md')
  await assert.rejects(ws.noteFromTemplate(a,'日记','今天','# 覆盖'),{code:'EEXIST'})
  await assert.rejects(ws.noteFromTemplate(a,'不存在','今天','# 今天'),{code:'ENOENT'})
  await ws.noteFromTemplate(a,'','今天','根目录')
  assert.equal(await fs.readFile(path.join(aPath,'日记/今天.md'),'utf8'),'# 今天')
  assert.deepEqual(await fs.readdir(path.join(aPath,'日记')),['今天.md'])
})
test('project template directory refuses symbolic links', {skip:process.platform==='win32'},async t=>{
  const {ws,a,aPath,bPath}=await fixture(t)
  await fs.symlink(bPath,path.join(aPath,'.inspiration'),'dir')
  await assert.rejects(ws.templateSave(a,null,null,'不能写','禁止'),{code:'INVALID'})
  await assert.rejects(ws.templateList(a),{code:'INVALID'})
  assert.deepEqual(await fs.readdir(bPath),[])
})
test('expands local title/date/week outside fenced and indented code with unknown variables left literal',()=>{
  const md=new MarkdownIt()
  const input='# {{标题}}\r\n{{日期}} · {{星期}} · {{未来}}\r\n\r\n> ~~~md\r\n> {{不提示}} {{标题}}\r\n> ~~~\r\n\r\n    {{标题}}\r\n{{日期}}'
  const {text,unknown}=expandTemplate(input,{title:'周报.md',date:new Date(2026,11,9,1),parse:s=>md.parse(s,{})})
  assert.equal(text,'# 周报\n2026-12-09 · 星期三 · {{未来}}\n\n> ~~~md\n> {{不提示}} {{标题}}\n> ~~~\n\n    {{标题}}\n2026-12-09')
  assert.deepEqual(unknown,['未来'])
  assert.deepEqual(builtInTemplates.map(x=>x.title),['每日手账','读书摘记','会议记录','待办事项'])
})

test('standalone task template creates a normal Markdown checklist with no fabricated completed tasks',()=>{
 const md=new MarkdownIt()
 const todo=builtInTemplates.find(x=>x.key==='todo')
 assert.equal(todo?.builtIn,true)
 const {text,unknown}=expandTemplate(todo.text,{title:'本周待办.md',date:new Date(2026,11,9),parse:s=>md.parse(s,{})})
 assert.deepEqual(unknown,[])
 assert.match(text,/^# 本周待办\n/)
 assert.match(text,/2026-12-09 · 星期三/)
 assert.match(text,/## 优先处理\n- \[ \]/)
 assert.match(text,/## 稍后处理\n- \[ \]/)
 assert.match(text,/## 已完成/)
 assert.doesNotMatch(text,/- \[x\]/i)
})
