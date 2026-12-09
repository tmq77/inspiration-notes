import test from 'node:test'
import assert from 'node:assert/strict'
import { Draft } from '../src/draft.mjs'
import { TabBook, tabCaption } from '../src/tabs.mjs'
const clean=text=>new Draft({text,version:text})
test('same names are independently addressable and labelled with a differing suffix',()=>{
 const b=new TabBook()
 const a=b.open('one','甲/日报/今天.md',clean('a'))
 const c=b.open('one','乙/日报/今天.md',clean('b'))
 assert.notEqual(a.id,c.id)
 assert.equal(b.open('one',a.rel,a.draft),a)
 assert.deepEqual(b.list('one'),[a,c])
 assert.equal(tabCaption(a,b.list('one')),'甲/日报')
 assert.equal(tabCaption(c,b.list('one')),'乙/日报')
 assert.equal(tabCaption(b.open('one','单独.md',clean('s')),b.list('one')),'')
})
test('background projects stay protected and saves only clean their owning draft',()=>{
 const b=new TabBook(),a=b.open('one','同名.md',clean('a')),c=b.open('two','同名.md',clean('b'))
 a.draft.edit('A');a.draft.images.set('assets/a.png',{preview:'A'})
 c.draft.edit('B');c.draft.saved('B','b2')
 assert.deepEqual(b.dirty(),[a])
 assert.deepEqual(b.dirty('two'),[])
 assert.equal(b.active('one').draft.images.get('assets/a.png').preview,'A')
})
test('closing an inactive tab never changes the active tab and active close selects adjacent',()=>{
 const b=new TabBook(),a=b.open('p','a.md',clean('a')),c=b.open('p','c.md',clean('c')),d=b.open('p','d.md',clean('d'))
 b.activate('p',c);b.close('p',a)
 assert.equal(b.active('p'),c)
 b.close('p',c);assert.equal(b.active('p'),d)
 b.close('p',d);assert.equal(b.active('p'),null)
 assert.equal(b.hasSession('p'),true)
})
test('folder move finds inactive affected drafts, preserves tab identity and avoids sibling prefixes',()=>{
 const b=new TabBook(),a=b.open('p','日记/今天.md',clean('a')),c=b.open('p','日记2/今天.md',clean('b'))
 a.draft.edit('A');a.mark={rel:a.rel,index:2}
 assert.deepEqual(b.affected('p','日记'),[a])
 a.draft.saved('A','a2')
 b.remap('p','日记','归档/日记')
 assert.equal(b.find('p','归档/日记/今天.md'),a)
 assert.equal(a.mark.rel,'归档/日记/今天.md')
 assert.equal(b.active('p'),c)
})
