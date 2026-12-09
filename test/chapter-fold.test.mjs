import test from 'node:test'
import assert from 'node:assert/strict'
import {foldSections,foldVisibility} from '../src/chapter-fold-model.mjs'

test('folds a heading to next equal or higher level without hiding metadata for the next section',()=>{
 const rows=[{}, {level:1}, {}, {anchor:true}, {level:2}, {}, {anchor:true}, {level:1}, {}]
 const sections=foldSections(rows)
 assert.deepEqual([...sections],[[1,{from:2,to:6}],[4,{from:5,to:6}],[7,{from:8,to:9}]])
 assert.deepEqual([...foldVisibility(sections,new Set([1,4]))],[[2,[1]],[3,[1]],[4,[1]],[5,[1,4]]])
})
test('heading with no children has no useless fold toggle',()=>{
 assert.deepEqual([...foldSections([{level:6},{level:5}])],[])
})
