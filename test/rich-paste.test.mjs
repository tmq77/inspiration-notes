import test from 'node:test'
import assert from 'node:assert/strict'
import {clipboardWebURL,markdownCell,markdownCodeSpan} from '../src/rich-paste-model.mjs'
test('only ordinary HTTP(S) link destinations, without credentials, remain links',()=>{
 assert.equal(clipboardWebURL('https://example.test/a (b)'), 'https://example.test/a%20%28b%29')
 assert.equal(clipboardWebURL('https://user:pass@example.test/'),null)
 assert.equal(clipboardWebURL('/relative/path'),null)
 assert.equal(clipboardWebURL('file:///tmp/a'),null)
 assert.equal(clipboardWebURL('https://example.test/abc\tdef'),null)
})
test('table delimiters and code backticks remain literal',()=>{
 assert.equal(markdownCell('A | B\nC'),'A \\| B C')
 assert.equal(markdownCodeSpan('let a = `x`'),'`` let a = `x` ``')
 assert.equal(markdownCodeSpan(' x '),'`  x  `')
})
