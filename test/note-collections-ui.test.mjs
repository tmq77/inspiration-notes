import test from 'node:test'
import assert from 'node:assert/strict'
import {arrangeRows} from '../src/note-collections-model.mjs'
const rows=[
 {title:'甲',fields:{points:10,tags:['蓝','绿'],done:true}},
 {title:'乙',fields:{points:2,tags:['红'],done:false}},
 {title:'丙',fields:{points:null,tags:null,done:null}},
]
test('collection sorting is numeric, missing values stay last, and typed field filters limit visible notes',()=>{
 assert.deepEqual(arrangeRows(rows,{sortKey:'points',descending:false}).map(x=>x.title),['乙','甲','丙'])
 assert.deepEqual(arrangeRows(rows,{sortKey:'points',descending:true}).map(x=>x.title),['甲','乙','丙'])
 assert.deepEqual(arrangeRows(rows,{filterKey:'tags',query:'绿'}).map(x=>x.title),['甲'])
 assert.deepEqual(arrangeRows(rows,{filterKey:'done',query:'否'}).map(x=>x.title),['乙'])
 assert.deepEqual(arrangeRows(rows,{query:'丙'}).map(x=>x.title),['丙'])
})
