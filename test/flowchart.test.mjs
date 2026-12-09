import {test} from 'node:test'
import assert from 'node:assert/strict'
import {parseFlowchart,serializeFlowchart,layoutFlowchart,flowTemplates} from '../src/flowchart-model.mjs'
test('wizard templates round trip labels, branches and shape',()=>{
 for(const {graph} of flowTemplates)assert.deepEqual(parseFlowchart(serializeFlowchart(graph)),graph)
 assert.equal(parseFlowchart('flowchart LR\nA[开始] -->|同意| B{结束}').edges[0].label,'同意')
})
test('only bounded inert Mermaid flowcharts render',()=>{
 for(const s of ['sequenceDiagram\nA-->B','flowchart TD\nA-->B\nclick A "https://example.com"','%%{init: {}}%%\nflowchart TD\nA','flowchart TD\nA["<img>"]','flowchart TD\nA-->A\n'+'x'.repeat(8100)])assert.throws(()=>parseFlowchart(s))
})
test('layout includes cycles and directional geometry within viewbox',()=>{
 const graph=parseFlowchart('flowchart LR\nA-->B\nB-->C\nC-->A')
 const l=layoutFlowchart(graph)
 assert.equal(l.nodes.length,3);assert.equal(l.edges.length,3)
 assert.ok(l.nodes.every(p=>p.x>=0&&p.y>=0&&p.x+p.w<=l.width&&p.y+p.h<=l.height))
})
