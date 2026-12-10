import {frontMatterRange} from './document-blocks.mjs'
import {readNoteTags} from './note-tags-model.mjs'

const tagsKey=/^(?:tags|"tags"|'tags')[ \t]*:(?:[ \t]|$)/m

export function separateVisualTags(text){
  const range=frontMatterRange(text)
  if(!range)return {header:'',body:text}
  const header=text.slice(0,range.to)
  if(!tagsKey.test(header)||readNoteTags(header).error)return {header:'',body:text}
  return {header,body:text.slice(range.to)}
}

export function joinVisualTags(header,body){
  if(!header||!body||/[\r\n]$/.test(header))return header+body
  return header+(header.match(/\r\n|\n|\r/)?.[0]||'\n')+body
}
