import {test} from 'node:test'
import assert from 'node:assert/strict'
import mkdtemp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {filteredNoteTree} from '../src/tree-filter.mjs'
import api from '../src/directory-copy.cjs'
test('file filter preserves visible folder hierarchy and distinguishes duplicate paths',()=>{
 const matched=filteredNoteTree(['A/专项/周报.md','B/周报.md','A/会议.md'],'周报')
 assert.deepEqual(matched.rows.map(x=>[x.rel,x.type,x.depth]),[
  ['A','dir',0],['A/专项','dir',1],['A/专项/周报.md','file',2],['B','dir',0],['B/周报.md','file',1]
 ])
 assert.deepEqual(filteredNoteTree(['A/a.md','B/a.md'],'B a').rows.map(x=>x.rel),['B','B/a.md'])
})
test('directory copy uses actual folder names, includes empty directories, excludes hidden files/symlinks and never reads content',async t=>{
 const fs=mkdtemp,{Workspace}=await import('../src/workspace.cjs')
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'tree-092-')); t.after(()=>fs.rm(base,{force:true,recursive:true}))
 const root=path.join(base,'交付'); const outside=path.join(base,'外部')
 await fs.mkdir(path.join(root,'文档'),{recursive:true});await fs.mkdir(path.join(root,'空目录'));await fs.mkdir(outside);await fs.mkdir(path.join(root,'.git'))
 await fs.writeFile(path.join(root,'文档','需求.md'),'不应包含正文')
 await fs.writeFile(path.join(root,'readme.txt'),'外部格式')
 await fs.symlink(outside,path.join(root,'符号链接'),'junction')
 const w=new Workspace(path.join(base,'projects.json')); const p=await w.add(root)
 const data=await api.directoryMarkdown(w,p.id,'')
 // Match the file tree's locale-aware order, including the appropriate branch guides.
 const folders=(await w.list(p.id,'')).map(row=>row.name)
 assert.deepEqual(folders.slice().sort(),['文档','空目录'])
 const lines=folders[0]==='文档'?['├── 文档/','│   └── 需求.md','└── 空目录/']:['├── 空目录/','└── 文档/','    └── 需求.md']
 assert.equal(data.text,['```text','交付/',...lines,'```'].join('\n'))
 assert.doesNotMatch(data.text,/不应包含|符号链接|readme\.txt|\.git|\/tmp\//)
 await assert.rejects(api.directoryMarkdown(w,p.id,'../外部'))
})
