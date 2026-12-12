import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile,mkdir,rm,rename} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {Workspace} from '../src/workspace.cjs'
import {appendNoteToFile} from '../src/append-note.cjs'
import {prepareAppend,formatDroppedNote} from '../src/append-note-model.mjs'
import {resolveNoteLink} from '../src/note-navigation.mjs'

test('append preserves the target body, rebases relative links and adds a portable source link',()=>{
  const result=prepareAppend('原来的正文','选中 [文档](./参照.md) 和 ![图](./assets/a.png)',{source:'旧/四月 #.md',target:'新/周报.md'})
  assert.match(decodeURI(result.text),/^原来的正文\n\n> 摘自：\[四月 #\]\(\.\.\/旧\/四月 %23\.md\)/u)
  assert.match(decodeURI(result.text),/\.\.\/旧\/参照\.md/)
  assert.match(decodeURI(result.text),/\.\.\/旧\/assets\/a\.png/)
  assert.deepEqual(result.images,['./assets/a.png'])
  assert.throws(()=>prepareAppend('未闭合\n\x60\x60\x60js','摘录',{source:'旧.md',target:'新.md'}))
  assert.throws(()=>prepareAppend('正文','摘录',{source:'同.md',target:'同.md'}))
})
test('drop reuses the relative link encoder and rejects stale or foreign identities',()=>{
  const active={project:'p',file:'周报/五月.md'}
  const drop={project:'p',source:'项目/前 后[#]%.md'}
  const result=formatDroppedNote(drop,active,drop)
  assert.equal(resolveNoteLink(active.file,result.href),drop.source)
  assert.match(result.markdown,/\\\[#\\\]/)
  assert.throws(()=>formatDroppedNote(drop,{...active,project:'q'},drop))
  assert.throws(()=>formatDroppedNote(drop,active,{...drop,source:'别的.md'}))
})
test('append checks raw optimistic version and preserves BOM and mixed line-endings',async()=>{
  const temp=await mkdtemp(path.join(os.tmpdir(),'note-append-'))
  try{
    const root=path.join(temp,'notes');await mkdir(root)
    const file=path.join(root,'目标.md'),original=Buffer.from('\ufeff旧首行\r\n第二行\n尾巴')
    await writeFile(file,original);await writeFile(path.join(root,'来源.md'),'原文')
    const ws=new Workspace(path.join(temp,'projects.json')),project=await ws.add(root)
    const old=await ws.read(project.id,'目标.md')
    await rename(file,path.join(root,'原稿.md'))
    await writeFile(file,original)
    await assert.rejects(appendNoteToFile(ws,{id:project.id,source:'来源.md',target:'目标.md',base:old.version,identity:old.identity,suffix:'摘录'}),{code:'CONFLICT'})
    const snap=await ws.read(project.id,'目标.md')
    const result=await appendNoteToFile(ws,{id:project.id,source:'来源.md',target:'目标.md',base:snap.version,identity:snap.identity,suffix:'\n\n> 摘自：[来源](./来源.md)\n\n摘录\n'})
    assert.equal(result.identity,(await ws.read(project.id,'目标.md')).identity)
    assert.notEqual(result.version,snap.version)
    assert.deepEqual((await readFile(file)).subarray(0,original.length),original)
    await assert.rejects(appendNoteToFile(ws,{id:project.id,source:'来源.md',target:'目标.md',base:snap.version,suffix:'\n\n新内容\n'}),{code:'CONFLICT'})
    assert.equal(await readFile(path.join(root,'来源.md'),'utf8'),'原文')
  }finally{await rm(temp,{recursive:true,force:true})}
})
