import test from 'node:test'
import assert from 'node:assert/strict'
import {buildOutlineMap,layoutOutlineMap,fitOutlineMap} from '../src/outline-map-model.mjs'

const item=(depth,index,label='重复')=>({depth,index,label,line:index*3+1})
test('a file root nests skipped headings under nearest shallower ancestor, preserving duplicate identities',()=>{
  const items=[item(1,0),item(3,1),item(6,2),item(2,3),item(1,4),item(4,5)]
  const root=buildOutlineMap('研究.md',items)
  assert.equal(root.label,'研究.md')
  assert.equal(root.descendants,6)
  assert.deepEqual(root.children.map(n=>n.item.index),[0,4])
  assert.deepEqual(root.children[0].children.map(n=>n.item.index),[1,3])
  assert.equal(root.children[0].children[0].children[0].item,items[2])
  assert.equal(root.children[0].descendants,3)
})

test('opens two heading layers and lays out descendants left→right without overlaps',()=>{
  const root=buildOutlineMap('研究.md',[item(1,0),item(3,1),item(6,2),item(2,3),item(1,4),item(4,5)])
  const collapsed=layoutOutlineMap(root)
  assert.deepEqual(collapsed.nodes.map(n=>n.node.item?.index),[undefined,0,1,3,4,5])
  assert.equal(collapsed.links.length,5)
  const expanded=layoutOutlineMap(root,new Map([[1,true],[4,false]]))
  assert.deepEqual(expanded.nodes.map(n=>n.node.item?.index),[undefined,0,1,2,3,4])
  assert.equal(expanded.nodes.find(n=>n.node.item?.index===1).expanded,true)
  for(const {from,to} of expanded.links)assert.ok(from.x+from.width<to.x)
  assert.notEqual(expanded.nodes[4].y,expanded.nodes[2].y)
})

test('fit centers a small map, scales down bigger maps, and does not zoom in past 100%',()=>{
  assert.deepEqual(fitOutlineMap({width:200,height:100},{width:500,height:400}),{scale:1,x:150,y:150})
  const fit=fitOutlineMap({width:1000,height:200},{width:548,height:480})
  assert.deepEqual(fit,{scale:.5,x:24,y:190})
})
