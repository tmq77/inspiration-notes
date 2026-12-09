import test from 'node:test'
import assert from 'node:assert/strict'
import { Draft } from '../src/draft.mjs'
import { DraftBackups,fromBackup } from '../src/draft-backups.mjs'
test('a late backup cannot resurrect a subsequently discarded draft',async()=>{
 const calls=[]
 let release
 const gate=new Promise(resolve=>{release=resolve})
 const queue=new DraftBackups({write:async(_p,_rel,doc)=>{calls.push(['write',doc.text]);await gate},remove:async()=>{calls.push(['remove'])},snapshot:d=>({text:d.text}),delay:20000})
 const d=new Draft({text:'原稿',version:'v'});d.edit('旧草稿')
 queue.observe('p','今天.md',d)
 const saving=queue.flush()
 await Promise.resolve();await Promise.resolve()
 const discard=queue.discard('p','今天.md');release()
 await saving;await discard
 assert.deepEqual(calls,[['write','旧草稿'],['remove']])
})
test('clean undo clears its own backup only, new typing after a save keeps a new version',async()=>{
 const calls=[]
 const queue=new DraftBackups({write:async(_p,_rel,doc)=>calls.push(doc),remove:async()=>calls.push('remove'),snapshot:d=>({text:d.text,version:d.version}),delay:20000})
 const d=new Draft({text:'original',version:'0'})
 queue.observe('p','other.md',d)
 assert.deepEqual(calls,[])
 d.edit('before');queue.observe('p','today.md',d);await queue.flush()
 d.edit('after');d.saved('before','1');queue.observe('p','today.md',d);await queue.flush()
 assert.deepEqual(calls,[{text:'before',version:'0'},{text:'after',version:'1'}])
 d.edit('before');queue.observe('p','today.md',d);await queue.flush()
 assert.equal(calls.at(-1),'remove')
})
test('restore keeps the original optimistic version and reconstructs staged image objects',()=>{
 const d=fromBackup({base:'A',text:'B',version:'old',mode:'split',images:[{name:'x.png',data:'AAEC'}]})
 assert.equal(d.dirty,true);assert.equal(d.version,'old');assert.equal(d.mode,'split')
 assert.deepEqual([...d.images.get('assets/x.png').bytes],[0,1,2])
 assert.equal(d.images.get('assets/x.png').preview,'data:image/png;base64,AAEC')
})
