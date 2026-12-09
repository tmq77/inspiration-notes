import test from 'node:test'
import assert from 'node:assert/strict'
import { NoteNavigation,rankNotes,makeNoteLink,resolveNoteLink } from '../src/note-navigation.mjs'

test('ranks names above matching folders, retaining distinct relative paths',()=>{
 const paths=['工作/今天.md','日记/今天.md','今天/草稿.md','会议/归档.md']
 assert.deepEqual(rankNotes(paths,'今天'),['工作/今天.md','日记/今天.md','今天/草稿.md'])
 assert.deepEqual(rankNotes(paths,'日记 今天'),['日记/今天.md'])
 assert.deepEqual(rankNotes(['读书/Ｗｉｎｄｏｗｓ.md'],'windows'),['读书/Ｗｉｎｄｏｗｓ.md'])
})
test('favorites and recently opened notes persist per project, remapping descendants only',()=>{
 let raw
 const storage={getItem:()=>raw,setItem:(_,value)=>{raw=value}}
 const n=new NoteNavigation(storage)
 n.visit('one','日记/今天.md');n.visit('one','日记2/今天.md')
 n.toggleFavorite('one','日记/今天.md');n.toggleFavorite('two','日记/今天.md')
 n.remap('one','日记','归档/日记')
 const r=new NoteNavigation(storage)
 assert.deepEqual(r.favorites('one'),['归档/日记/今天.md'])
 assert.deepEqual(r.favorites('two'),['日记/今天.md'])
 assert.deepEqual(r.recent('one'),['日记2/今天.md','归档/日记/今天.md'])
 assert.equal(r.peek('one',-1),null)
})
test('back and forward target each visit and carry saved paragraph, until a new branch is opened',()=>{
 const n=new NoteNavigation()
 n.visit('p','A.md')
 n.mark('p',{rel:'A.md',index:12,view:'visual',version:'a'})
 n.visit('p','B.md');n.visit('p','C.md')
 const b=n.peek('p',-1)
 assert.equal(b.rel,'B.md');n.visit('p','B.md',b.index)
 const a=n.peek('p',-1)
 assert.equal(a.bookmark.index,12)
 n.visit('p','A.md',a.index)
 assert.equal(n.peek('p',1).rel,'B.md')
 n.visit('p','D.md')
 assert.equal(n.peek('p',1),null)
 assert.equal(n.peek('p',-1).rel,'A.md')
})
test('links round-trip relative paths with spaces, brackets, CJK and hash without allowing escape',()=>{
 const source='日记/今天.md',target='会议/今天 #1 (甲)[B].md',link=makeNoteLink(source,target)
 assert.match(link,/^\[今天 #1 \(甲\)\\\[B\\\]\]\(\.\.\//)
 const url=link.slice(link.indexOf('](')+2,-1)
 assert.match(url,/%23/)
 assert.equal(resolveNoteLink(source,url),target)
 assert.equal(resolveNoteLink('root.md','./note.md#heading'),'note.md')
 for(const v of ['../../x.md','https://site/x.md','/x.md','%2Fetc.md','..%2Fx.md','\\bad.md','bad%00.md','not.txt'])assert.equal(resolveNoteLink(source,v),null,v)
})
