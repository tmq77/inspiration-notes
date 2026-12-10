import test from 'node:test'
import assert from 'node:assert/strict'
import {buildFormula,formulaSourceEdit} from '../src/formula-builder-model.mjs'

test('fraction slots preserve nested expressions and use the live renderer',()=>{
  const {latex,html}=buildFormula('fraction',['x^2','1+\\sqrt{y}'],'inline')
  assert.equal(latex,'\\frac{x^2}{1+\\sqrt{y}}')
  assert.match(html,/<mfrac>/)
})

test('root, scripts and editable matrix use standard TeX constructs',()=>{
  assert.equal(buildFormula('root',['x+3',''],'block').latex,'\\sqrt{x+3}')
  assert.equal(buildFormula('root',['x+3','3'],'block').latex,'\\sqrt[3]{x+3}')
  assert.equal(buildFormula('power',['x+y','2'],'inline').latex,'{x+y}^{2}')
  assert.equal(buildFormula('subscript',['a','n+1'],'inline').latex,'{a}_{n+1}')
  const {latex,html}=buildFormula('matrix',['1','x','y','0','2','z'],'block',{rows:2,cols:3})
  assert.equal(latex,'\\begin{bmatrix}1 & x & y \\\\ 0 & 2 & z\\end{bmatrix}')
  assert.match(html,/<mtable/)
  assert.match(html,/class="katex-display"/)
})

test('empty, malformed and unsafe input produces no insertable formula',()=>{
  for(const values of [['1',' '],['{x','2'],['x','$x$'],['1','\\href{https://example.com}{x}'],['x','a'.repeat(250)]]){
    assert.throws(()=>buildFormula('fraction',values,'inline'))
  }
  assert.throws(()=>buildFormula('matrix',['1','2','3'],'block',{rows:2,cols:2}))
  assert.throws(()=>buildFormula('matrix',['1','2','3','4'],'block',{rows:2,cols:2.5}))
  assert.throws(()=>buildFormula('root',['x',''],'elsewhere'))
})

function apply(text,edit){return text.slice(0,edit.from)+edit.insert+text.slice(edit.to)}

test('inline replaces only the intended selection and block inserts below the source line',()=>{
  let source='甲 这里 乙'
  let edit=formulaSourceEdit(source,{from:2,to:4},buildFormula('fraction',['1','2'],'inline'))
  assert.equal(apply(source,edit),'甲 $\\frac{1}{2}$ 乙')
  assert.equal(edit.anchor,15)
  source='已有正文\n\n下一段'
  edit=formulaSourceEdit(source,{from:2,to:2},buildFormula('root',['2',''],'block'))
  assert.equal(apply(source,edit),'已有正文\n\n$$\n\\sqrt{2}\n$$\n\n下一段')
})

test('source insertion rejects ambiguous or non-rendering locations instead of writing raw delimiters',()=>{
  const inline=buildFormula('fraction',['1','2'],'inline')
  const block=buildFormula('root',['2',''],'block')
  assert.equal(formulaSourceEdit('前方2',{from:2,to:2},inline),null)
  assert.equal(formulaSourceEdit('`literal`',{from:4,to:4},inline),null)
  const fence='\x60\x60\x60python\nprint(1)\n\x60\x60\x60'
  assert.equal(formulaSourceEdit(fence,{from:13,to:13},block),null)
  const yaml='---\ntitle: Doc\n---\n\n# One'
  assert.equal(formulaSourceEdit(yaml,{from:12,to:12},inline),null)
  assert.equal(formulaSourceEdit('a\nb',{from:0,to:3},inline),null)
})

test('block insertion preserves all lines of its enclosing paragraph or list',()=>{
  const block=buildFormula('root',['2',''],'block')
  const formula='\n\n$$\n\\sqrt{2}\n$$'
  const paragraph='首行正文\n这是同一段的第二行\n\n下一个段落'
  assert.equal(apply(paragraph,formulaSourceEdit(paragraph,{from:2,to:2},block)),
    '首行正文\n这是同一段的第二行'+formula+'\n\n下一个段落')
  const list='- 第一项\n  第一项的下一行\n- 第二项\n\n下一个段落'
  assert.equal(apply(list,formulaSourceEdit(list,{from:3,to:3},block)),
    '- 第一项\n  第一项的下一行\n- 第二项'+formula+'\n\n下一个段落')
})
