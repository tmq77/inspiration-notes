import {shouldDeferPreview} from './large-editor.mjs'
import {isStableHeadingId} from './stable-anchors.mjs'
export const maxReaderCharacters=48000
export function readerPage(text,start=0){
  if(start===0&&!shouldDeferPreview(text))return {text,start:0,end:text.length}
  const cap=Math.min(text.length,start+maxReaderCharacters)
  if(cap===text.length)return {text:text.slice(start,cap),start,end:cap}
  const floor=start+Math.round(maxReaderCharacters*.65)
  const blank=text.lastIndexOf('\n\n',cap-2)
  const line=text.lastIndexOf('\n',cap-1)
  let end=blank>=floor?blank+2:line>=floor?line+1:cap
  // Never split a UTF-16 surrogate pair when a paragraph exceeds a page.
  if(/[\ud800-\udbff]/.test(text.charAt(end-1))&&/[\udc00-\udfff]/.test(text.charAt(end)))end--
  return {text:text.slice(start,end),start,end}
}
export function chooseReadingTarget(elements,id){
  if(!id)return null
  if(isStableHeadingId(id)){
    const anchors=elements.filter(el=>el.id===id&&(el.classList.contains('note-stable-anchor')||el.dataset.noteStableHeading===id))
    if(anchors.length!==1)return null
    const target=anchors[0]
    return target.classList.contains('note-stable-anchor')?target.nextElementSibling:target
  }
  return elements.find(el=>el.id===id)??elements.find(el=>el.dataset.noteHeading===id)??null
}
