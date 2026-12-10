import {EditorView} from '@codemirror/view'
import {HighlightStyle,syntaxHighlighting} from '@codemirror/language'
import {tags as t} from '@lezer/highlight'

const palette=HighlightStyle.define([
  {tag:[t.keyword,t.operatorKeyword,t.heading,t.definitionKeyword],color:'var(--code-keyword)'},
  {tag:[t.string,t.inserted,t.character,t.regexp],color:'var(--code-string)'},
  {tag:[t.propertyName,t.attributeName,t.className,t.labelName,t.function(t.variableName),t.tagName],color:'var(--code-name)'},
  {tag:[t.number,t.bool,t.atom,t.constant(t.name),t.typeName],color:'var(--code-value)'},
  {tag:[t.comment,t.meta,t.processingInstruction],color:'var(--code-muted)'},
  {tag:[t.invalid,t.deleted],color:'var(--code-error)'}
])

// Do not set a fixed dark flag: the project paper controls both schemes via CSS.
export const codePaperTheme=[
  EditorView.theme({
    '&':{backgroundColor:'var(--code-surface)',color:'var(--code-ink)',lineHeight:'1.58'},
    '&.cm-focused':{outline:'none'},
    '.cm-content':{caretColor:'var(--focus)',padding:'9px 0 11px'},
    '.cm-line':{padding:'0 13px'},
    '.cm-gutters':{backgroundColor:'var(--code-surface)',color:'var(--code-muted)',borderRight:'1px solid var(--code-edge)'},
    '.cm-activeLine, .cm-activeLineGutter':{backgroundColor:'var(--code-current)'},
    '.cm-cursor, .cm-dropCursor':{borderLeftColor:'var(--focus)'},
    '& .cm-selectionBackground, &.cm-focused .cm-selectionBackground, & .cm-content ::selection':{backgroundColor:'var(--code-selection)'},
    '.cm-foldPlaceholder':{backgroundColor:'var(--code-current)',color:'var(--code-ink)',borderColor:'var(--code-edge)'},
    '.cm-panels, .cm-tooltip':{backgroundColor:'var(--code-surface)',color:'var(--code-ink)'}
  }),
  syntaxHighlighting(palette)
]
