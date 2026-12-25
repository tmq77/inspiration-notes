import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { outlineOf,outlineLayout,findRanges,OpenSequence,ReadingStore,restoreTarget } from '../src/navigation-model.mjs'
const md=new MarkdownIt()
const outline=source=>outlineOf(md.parse(source,{}))
test('short outlines float and skipped heading levels only indent for actual parents',()=>{
 const headings=outline('## 标题\n\n#### 子节\n\n### 次节\n\n# 其他')
 assert.deepEqual(outlineLayout([]),{compact:true,levels:[]})
 assert.deepEqual(outlineLayout(headings.slice(0,3)),{compact:true,levels:[0,1,1]})
 assert.deepEqual(outlineLayout(headings),{compact:false,levels:[0,1,1,0]})
})
test('ignores fenced headings, tracks source lines and differentiates repeated headings by position',()=>{
 const items=outline('# 发布\n\n## **总结**\n\n~~~md\n## 忽略\n~~~\n\n## 总结\n\n# 回滚\n\n## 总结')
 assert.deepEqual(items.map(x=>[x.line,x.label]),[[1,'发布'],[3,'总结'],[9,'总结'],[11,'回滚'],[13,'总结']])
 assert.equal(items[1].section,items[2].section)
 assert.notEqual(items[1].section,items[4].section)
})
test('restores an exact position only for the same disk version and a unique anchor after an external edit',()=>{
 const old=outline('# 发布\n\n## 回滚\n\n文字')
 const bookmark={view:'source',index:7,version:'old',section:old[1].section}
 assert.deepEqual(restoreTarget(bookmark,'old',old),{view:'source',index:7})
 const newer=outline('# 插入\n\n# 发布\n\n## 回滚\n\n新文字')
 assert.deepEqual(restoreTarget(bookmark,'new',newer),{heading:1+1,view:'source'})
 const ambiguous=outline('# 发布\n\n## 回滚\n\n## 回滚')
 assert.deepEqual(restoreTarget(bookmark,'new',ambiguous),{view:'source',index:1})
})
test('find treats query as literal, preserves original indexes and caps hit storage',()=>{
 assert.deepEqual(findRanges('前 Ctrl+C，后 ctrl+c','Ctrl+C'),{ranges:[{from:2,to:8},{from:11,to:17}],capped:false})
 assert.deepEqual(findRanges('回滚回滚回滚','回滚',2),{ranges:[{from:0,to:2},{from:2,to:4}],capped:true})
 assert.deepEqual(findRanges('中文',''),{ranges:[],capped:false})
})
test('latest request wins even when the same note is selected again',()=>{
 const o=new OpenSequence(),a=o.begin('A','今天.md'),b=o.begin('B','今天.md'),c=o.begin('A','今天.md')
 assert.equal(o.isCurrent(a),false)
 assert.equal(o.isCurrent(b),false)
 assert.equal(o.isCurrent(c),true)
 o.clear();assert.equal(o.isCurrent(c),false)
})
test('reading records are separate, metadata-only and remap only paths inside the moved folder',()=>{
 const data=new Map(),store=new ReadingStore({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)})
 store.set('a',{rel:'工作/今天.md',version:'A',view:'source',index:19,section:'aa',text:'绝不保存正文'})
 store.set('b',{rel:'工作/今天.md',version:'B',view:'visual',index:2})
 store.remap('a','工作','归档')
 assert.equal(store.get('a').rel,'归档/今天.md')
 assert.equal(store.get('b').rel,'工作/今天.md')
 assert(![...data.values()][0].includes('绝不保存正文'))
 store.set('b',null)
 assert.equal(store.get('b'),null)
})
