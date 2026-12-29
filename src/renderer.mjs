import './app-header.css'
import './window-caption.css'
import {mountNoteSnapshots} from './note-snapshots-ui.mjs'
import {createEmptyEditor,projectLocation,recentNotes,recoveryProjectName} from './empty-editor.mjs'
import {createUsageGuide} from './usage-guide.mjs'
import { compareMarkdownLines } from './release-100-model.mjs'
import { mountSideReference } from './side-reference.mjs'
import './side-reference.css'
import './release-100.css'
import {closeHistory} from '@milkdown/kit/prose/history'
import {mountAppendNote} from './append-note.mjs'
import {formatDroppedNote} from './append-note-model.mjs'
import {mountNoteProperties} from './note-properties.mjs'
import {createPreviewImageCache} from './preview-image-cache.mjs'
import {mountChapterSync} from './chapter-sync.mjs'
import { Crepe } from '@milkdown/crepe'
import { editorViewCtx, parserCtx, serializerCtx } from '@milkdown/kit/core'
import {visualProtectedPlan,inflateProtectedVisual} from './visual-protected-blocks.mjs'
import {installVisualProtectedEditor} from './visual-protected-editor.mjs'
import { prepareImages,stagedPayload } from './image-draft.mjs'
import { cleanHref,formatActions,keyboardCommand,tableMarkdown,linkText } from './editing.mjs'
import { focusEditor,linkSelection,putLink,putTable,putPlotBlock,captureVisualPlot,captureSourcePlot,insertParagraphBlock,insertDocumentStructure,sourceSelection,codeBlockContext,indentSourceCode,runEdit,tableActions,tableMenuState,applyTableAction,captureTableChart } from './editor-actions.mjs'
import { OpenSequence,ReadingStore } from './navigation-model.mjs'
import { createNavigation,findDecorations } from './navigation.mjs'
import {createImageViewer} from './image-viewer.mjs'
import {imageSizingToken,applyImageSizing,installVisualImageSizing,mountImageSizing} from './image-sizing.mjs'
import './image-sizing.css'
import {mountNoteTags} from './note-tags-ui.mjs'
import {separateVisualTags} from './visual-note-header.mjs'
import {mountInNoteBookmarks} from './in-note-bookmarks.mjs'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import { basicSetup, EditorView } from 'codemirror'
import {drawSelection,keymap,lineNumbers} from '@codemirror/view'
import {defaultKeymap,history,historyKeymap,isolateHistory} from '@codemirror/commands'
import {markdownMath,typesetMath,mathOptions} from './math-markdown.mjs'
import {createPreviewQueue,previewExcerpt,shouldUseLightEditor,shouldDeferPreview} from './large-editor.mjs'
import 'katex/dist/katex.min.css'
import './technical-editing.css'
import './plot.css'
import {installPlotFence,plotPlaceholder,watchPlots,mountPlot} from './plot-view.mjs'
import {installFlowchartFence,flowchartPlaceholder,watchFlowcharts} from './flowchart-view.mjs'
import {mountFlowchartWizard} from './flowchart-wizard.mjs'
import {mountTableConverter} from './table-converter.mjs'
import {mountTableChart} from './table-chart.mjs'
import {mountFormulaBuilder} from './formula-builder.mjs'
import {captureFormulaInsertion} from './formula-insert.mjs'
import {mountScreenshotAnnotator} from './screenshot-annotator.mjs'
import {mountExtractNote} from './extract-note.mjs'
import {parsePlot,stripPlotLabels,withPlotLabels} from './plot-model.mjs'
import {createPlotWizard} from './plot-wizard.mjs'
import {getWizardAnchors} from './plot-wizard-model.mjs'
import {buildExportDocument} from './note-export.mjs'
import {exportAppearance,exportSample} from './export-appearance.mjs'
import {planChapterExport,prepareChapterExport,applyHeadingNumbers} from './chapter-export.mjs'
import {visualHeadingNumbers,refreshVisualHeadingNumbers,mountOutlineExport} from './chapter-export-view.mjs'
import {sourceCodeLineHighlights,installVisualCodeLineHighlights,captureCodeLineHighlights} from './code-line-highlight-editor.mjs'
import {installCodeLineHighlightFence,parseHighlightLines,formatHighlightLines} from './code-line-highlights.mjs'
import {createWordStats} from './word-stats-view.mjs'
import {mountEditorContext} from './editor-context.mjs'
import {mountRichPaste} from './rich-paste.mjs'
import {editorRichClipboard} from './rich-copy.mjs'
import {mountOutlineSort} from './outline-sort.mjs'
import {installChapterFolds,foldPreview,unfoldChapterTarget} from './chapter-fold.mjs'
import {citationMarkdown,hasCitationTokens,mountCitationDialog} from './citations.mjs'
import './citations.css'
import './export-dialog.css'
import {initParagraphMenu} from './paragraph-menu.mjs'
import './paragraph-menu.css'
import {markdownCallouts,installCalloutEditor} from './callouts.mjs'
import {markdownInlineExtensions,installInlineEditor} from './inline-extensions.mjs'
import './inline-extensions.css'
import './callouts.css'
import './editor-caret.css'
import {isMarkdownComment} from './markdown-comments.mjs'
import {installVisualBlockMotion} from './visual-block-motion.mjs'
import {installVisualAnnotations,insertVisualFootnote} from './visual-annotations.mjs'
import {documentBlocks,frontMatterRange,hasDocumentBlocks,headingChoices,findHeading} from './document-blocks.mjs'
import {anchorInsertion,isStableHeadingId} from './stable-anchors.mjs'
import {installStableHeadingEditor,putFixedVisualLink} from './stable-anchor-editor.mjs'
import './stable-anchors.css'
import './document-blocks.css'
import {createCodePreferences,codeExtensions,updateCodeExtensions,codeBlockDefaultPlugin,applyCodePresentation} from './code-preferences.mjs'
import './code-preferences.css'
import { markdown } from '@codemirror/lang-markdown'
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { Draft } from './draft.mjs'
import {icon,noteLabel} from './icons.mjs'
import {createNotifications} from './notifications.mjs'
import { TabBook,tabCaption } from './tabs.mjs'
import './theme.css'
import './note-table.css'
import './code-paper.css'
import './quote-paper.css'
import {createInsertionLanguage} from './insertion-language.mjs'
import {createClosePrompt} from './close-prompt.mjs'
import {codePaperTheme} from './code-paper-theme.mjs'
import './settings.css'
import './typography.css'
import './paper-controls.css'
import './writing-view.css'
import './quick-open.css'
import './draft-rescue.css'
import './templates.css'
import './scrollbars.css'
import {createTemplateManager,createTemplatePicker} from './template-panels.mjs'
import {editorCommands} from './editor-commands.mjs'
import {createVisualSession} from './visual-session.mjs'
import {mountProjectIdentity} from './project-identity.mjs'
import {mountOutlineMap} from './outline-map.mjs'
import {mountNoteCollections} from './note-collections.mjs'
import {preparePortableExport} from './portable-export-preflight.mjs'
import {mountTableDrag,tableCaret} from './table-drag.mjs'
import {mountFocusSidebar} from './focus-sidebar.mjs'
import {markdownInlineInk,installInlineInk,mountInlineInk} from './inline-ink.mjs'
import {setLocalImageSource} from './image-geometry.mjs'
import { DraftBackups,serializeBackup,fromBackup } from './draft-backups.mjs'
import { createRecoveryPanel } from './recovery-panel.mjs'
import {createEditorSaves} from './editor-saves.mjs'
import {mountProjectFinder} from './project-finder.mjs'
import {mountQuickDrafts} from './quick-drafts.mjs'
import {filteredNoteTree} from './tree-filter.mjs'
import './directory-tools.css'
import { NoteNavigation,makeNoteLink,headingHref,parseNoteDestination,rankNotes } from './note-navigation.mjs'
import {initProjectTransfer} from './project-transfer.mjs'
import { createWritingView } from './writing-view.mjs'
import { initThemeSettings } from './theme-settings.mjs'
import { mountNoteIntake } from './note-intake.mjs'
import {mountNoteReader} from './note-reader.mjs'
import {createTransclusions,makeTransclusion,findTransclusions,hasTransclusions,expandTransclusions} from './note-transclusion.mjs'
import './note-transclusion.css'
import {mountNoteLinkPeek} from './note-link-peek.mjs'
import './note-link-peek.css'
import {createExternalNoteRefresh} from './external-note-refresh.mjs'
import {captureExternalCaret,restoreExternalCaret} from './external-note-refresh-view.mjs'
import {mountNoteStamps} from './note-stamps.mjs'
import './note-update.css'


const $=id=>document.getElementById(id)
const {notice,clearNotice,confirmSave}=createNotifications({toast:$('toast'),status:$('status'),icon})
const wordStats=createWordStats($('word-stats'))
import { mountToolbarTips } from './toolbar-tips.mjs'
import './toolbar.css'
import './tree-icons.css'
import './workspace-surface.css'
import './theme-sketch.css'
import {createNoteList,positionMarker,tabScrollDelta} from './note-list.mjs'
import {mountNoteTools} from './note-tools.mjs'
for(const el of document.querySelectorAll('[data-icon]')) el.prepend(icon(el.dataset.icon))
mountToolbarTips(document.getElementById('doc-actions'),document.getElementById('doc-action-tip'))
const noteTools=mountNoteTools(document,{
  async selectMode(next){
    const current=draft
    if(next==='visual')return setEditorMode('visual',true)
    if(mounted?.kind!=='split')await setEditorMode('split',true)
    if(draft===current&&mounted?.kind==='split'&&mounted.sourceOnly!==(next==='source')){
      $('source-pane').querySelector('.source-mode-toggle').click()
    }
  }
})
const md=new MarkdownIt({html:false}).use(markdownMath).use(installPlotFence).use(installFlowchartFence).use(installCodeLineHighlightFence).use(markdownCallouts).use(documentBlocks).use(citationMarkdown).use(markdownInlineExtensions).use(markdownInlineInk)
watchPlots($('editor'),{
  copyImage:window.notes.copyPlotImage?data=>api('copyPlotImage',data):null,
  editPlot:editGraph,
  canEdit:(shell,owner)=>Boolean(owner||shell.dataset.plotFrom!=null&&mounted?.kind==='split'&&!mounted.manual),
  anchors:source=>getWizardAnchors(stripPlotLabels(source))
})
watchFlowcharts($('editor'))
const rawScan=new MarkdownIt({html:true}).use(documentBlocks).use(markdownInlineInk)
const imageRule=md.renderer.rules.image
md.renderer.rules.image=(tokens,i,...args)=>{
  const token=tokens[i];imageSizingToken(token);token.attrSet('data-note-image',token.attrGet('src')||'');token.attrSet('src','')
  return imageRule(tokens,i,...args)
}
for(const type of ['th_open','td_open']){
  md.renderer.rules[type]=(tokens,i,options,_env,self)=>{
    const t=tokens[i]
    const style=t.attrGet('style')
    const align=/^text-align:\s*(left|center|right)$/.exec(style??'')
    if(align){
      t.attrs=t.attrs.filter(([key])=>key!=='style')
      t.attrSet('data-note-align',align[1])
    }
    return self.renderToken(tokens,i,options)
  }
}
md.core.ruler.after('inline','notes_tasks',state=>{
  for(let i=2;i<state.tokens.length;i++){
    const t=state.tokens[i]
    if(t.type!=='inline'||state.tokens[i-2]?.type!=='list_item_open')continue
    const first=t.children?.[0]
    if(first?.type!=='text')continue
    const m=/^\[([ xX])\]\s+/.exec(first.content)
    if(m){
      state.tokens[i-2].attrJoin('class','preview-task')
      const mark=new state.Token('html_inline','span',0)
      mark.content=m[1]===' '?'<span class="task-box" role="img" aria-label="未完成"></span>':'<span class="task-box is-checked" role="img" aria-label="已完成">✓</span>'
      first.content=first.content.slice(m[0].length)
      t.children.unshift(mark)
    }
  }
})
const parentOf=rel=>rel.includes('/')?rel.slice(0,rel.lastIndexOf('/')):''
const displayPath=(p,rel)=>p?p.root+(rel?p.root.match(/[\\/]$/)?rel.replaceAll('/',p.root.includes('\\')?'\\':'/'):
  (p.root.includes('\\')?'\\':'/')+rel.replaceAll('/',p.root.includes('\\')?'\\':'/'):''):''
let projects=[],project=null,selected='',rel='',draft=null,mode='visual',expanded=new Set(['']),busy=false,saving=false
let sideReference,mounted=null,lightEditor=false,dialogKind='',treeEpoch=0,editorEpoch=0,compareEpoch=0,copyParent=''
let management=null,moveParent='',moveReady=false,moveEpoch=0,menuAnchor=null,imagePending=null
let codeLanguageEdit=null,codeLinesEdit=null,chapterExport=null,plotRecord=null,exporting=false,editDialog=null,composing=false,closingRequested=false,loading=null,failedOpen=null,openTimer=null
const openSequence=new OpenSequence()
const bibliographies=new Map(),bibliographyLoads=new Map()
let citationPosition=null
const citationDialog=mountCitationDialog({
  api,getProject:()=>project?.id,
  onChange:(entries,id)=>{
    bibliographies.set(id,entries)
    if(id===project?.id&&mounted?.kind==='split'&&!mounted.manual&&!mounted.sourceOnly&&/\[@/.test(draft?.text??'')){
      const paper=$('preview')
      if(paper)renderQueue.schedule({record:mounted,paper,text:draft.text})
    }
  },
  onInsert:insertCitation
})
async function refreshCitations(id){
  if(typeof window.notes.citationList!=='function')return []
  if(bibliographyLoads.has(id))return bibliographyLoads.get(id)
  const task=api('citationList',id).then(entries=>{
    bibliographies.set(id,entries)
    return entries
  }).finally(()=>bibliographyLoads.delete(id))
  bibliographyLoads.set(id,task)
  return task
}
function citationCount(text,key){
  let count=0
  function visit(tokens){
    for(const token of tokens){
      if(token.type==='note_citation'&&token.meta.keys.includes(key))count++
      if(token.children)visit(token.children)
    }
  }
  visit(md.parse(text,{}))
  return count
}
async function insertCitation(key){
  const pos=citationPosition
  if(!pos||draft!==pos.draft||project?.id!==pos.project)return false
  if(mounted?.kind!=='split')await setEditorMode('split')
  if(mounted?.kind!=='split'||draft!==pos.draft)return false
  const ed=mounted.editor,at=pos.at
  const before=draft.text.slice(0,at),after=draft.text.slice(at)
  const insertion=(before&&!/\s$/.test(before)?' ':'')+'[@'+key+']'
  if(citationCount(before+insertion+after,key)<=citationCount(draft.text,key))throw new Error('请将引用插在普通正文里，不能放进代码或链接。')
  ed.dispatch({changes:{from:at,insert:insertion},selection:{anchor:at+insertion.length},scrollIntoView:true,userEvent:'input'})
  afterCommand(mounted)
  citationPosition=null
  return true
}
const renderQueue=createPreviewQueue({paint:work=>{
  if(mounted!==work.record||work.record.sourceOnly||draft!==work.record.draft||loading||!work.paper.isConnected)return
  if(shouldDeferPreview(work.text)){work.record.manualPreview();return}
  work.record.previewText=work.text
  const headings=previewInto(work.paper,work.text)
  const mark=work.record.previewMark
  work.record.previewMark=null
  if(mark?.view==='preview')navigation.mount(mark,{preserve:true})
  if(work.record.pendingAnchor){
    jumpRenderedHeading(work.paper,work.record.pendingAnchor)
    work.record.pendingAnchor=null
  }
  work.paper.parentElement?.removeAttribute('aria-busy')
  if(work.record.linkScrollOrigin){
    const origin=work.record.linkScrollOrigin
    work.record.linkScrollOrigin=null
    restoreLinkScroll(origin,true)
  }
  work.record.chapterSync?.paint(headings,work.text)
}})
const tabs=new TabBook(),trees=new Map(),externalChanges=new WeakMap()
let tabSignature='',guardAction=null
const storage=(()=>{try{return window.localStorage}catch{return null}})()
const numberHeadings=$('preview-number-headings')
function refreshNumbering(){
  const root=$('preview')
  if(root)applyHeadingNumbers(root,numberHeadings.checked&&!mounted?.manual)
  if(mounted?.kind==='visual')refreshVisualHeadingNumbers(mounted.editor.editor.action(ctx=>ctx.get(editorViewCtx)))
}
const imageViewer=createImageViewer()
const imageSizing=mountImageSizing($('editor'),{
  current:()=>mounted,viewOf:record=>record.editor.editor.action(ctx=>ctx.get(editorViewCtx)),
  normalizeLink:url=>md.normalizeLink(url),notice,
  // Applying a size is allowed inside the sizing dialog itself.
  blocked:()=>!commandState(document.querySelector('dialog[open]:not(.note-image-size-dialog)')).canFlush,
  onOpen:()=>{hideFormat();dismissManagementMenu();paragraphMenu.close()}
})
const currentTagContext=()=>({projectId:project?.id,relativePath:rel,markdown:draft?.text??'',draft})
const noteTags=mountNoteTags({
  api,getContext:currentTagContext,notify:notice,opener:$('project'),
  onChange:applyTagEdit,onOpen:file=>openTreeNote(file)
})
const inNoteBookmarks=mountInNoteBookmarks({
  api:typeof window.notes.bookmarkRead==='function'?api:undefined,editorRoot:$('editor'),blocked:transitionsBlocked,
  storage,context:()=>({record:mounted,text:draft?.text??'',project:project?.id,file:rel}),
  notify:notice,opener:$('note-bookmarks-trigger'),switchMode:kind=>setEditorMode(kind)
})
$('note-bookmarks-trigger').onclick=()=>{
  if(transitionsBlocked()||!draft||!mounted||loading||failedOpen)return
  if(sync())inNoteBookmarks.open()
}
async function applyTagEdit(next,original){
  requireSync()
  if(!original?.draft||original.draft!==draft||original.relativePath!==rel||original.projectId!==project?.id||original.markdown!==draft.text)
    throw new Error('笔记已切换或变化，请关闭标签面板后重试。')
  if(mounted?.kind==='visual'&&mounted.draft===draft){
    const update=separateVisualTags(next),before=separateVisualTags(draft.text)
    if(!update.header||update.body!==before.body)throw new Error('暂时无法安全更新标签。')
    mounted.visualHeader=update.header
    if(next!==draft.text){draft.edit(next);navigation.documentChanged();status()}
    return
  }
  if(mounted?.kind!=='split')await setEditorMode('split')
  if(original.draft!==draft||original.markdown!==draft.text||mounted?.kind!=='split')
    throw new Error('暂时无法更新这篇笔记的标签。')
  const ed=mounted.editor,prev=ed.state.doc.toString()
  if(prev===next)return
  if(prev!==original.markdown)throw new Error('笔记内容已变化，请重新打开标签面板。')
  let from=0,tail=0
  while(from<Math.min(prev.length,next.length)&&prev.charCodeAt(from)===next.charCodeAt(from))from++
  while(tail<Math.min(prev.length,next.length)-from&&prev.charCodeAt(prev.length-1-tail)===next.charCodeAt(next.length-1-tail))tail++
  ed.dispatch({changes:{from,to:prev.length-tail,insert:next.slice(from,next.length-tail)},
    annotations:isolateHistory.of('full'),userEvent:'input.tags'})
}
const insertionLanguage=createInsertionLanguage({host:$('insertion-language'),storage})
const closePrompt=createClosePrompt($)
const codePrefs=createCodePreferences({host:$('settings-code-controls'),storage,onChange:prefs=>{
  const scope=$('editor')
  applyCodePresentation(scope,prefs)
  if(mounted?.kind==='visual'){
    const r=mounted
    r.editor.editor.action(ctx=>{r.codeBundle=updateCodeExtensions(ctx,r.codeBundle,prefs)})
  }
}})
const reading=new ReadingStore(storage),noteNavigation=new NoteNavigation(storage)
const navigation=createNavigation({$,reading,parse:text=>md.parse(text,{}),
  context:()=>({project,rel,draft,mounted,loading}),
  canEdit:()=>!busy&&!saving&&!imagePending&&!closingRequested&&!loading&&!failedOpen,
  onEdit:()=>sync(),
  onMark:mark=>{const tab=tabs.find(project?.id,mark.rel);if(tab?.draft===draft)tab.mark=mark;noteNavigation.mark(project?.id,mark)}})
mountOutlineSort({
  list:$('outline-list'),context:()=>({record:mounted,draft,project:project?.id,file:rel}),
  parse:text=>md.parse(text,{}),onChange:()=>sync(),notify:notice,
  blocked:()=>transitionsBlocked()||loading||failedOpen||composing
})
mountOutlineExport({list:$('outline-list'),blocked:()=>transitionsBlocked()||Boolean(mounted?.manual)||loading||failedOpen||composing,
  onExport:(line,trigger)=>{trigger.focus({preventScroll:true});openNoteExport(line)}})
const outlineMap=mountOutlineMap({
  getOutline:()=>sync()?navigation.outlineSnapshot():[],
  jumpTo:item=>navigation.jumpOutlineItem(item),getFileName:()=>rel,
  blocked:()=>transitionsBlocked()||Boolean(loading||failedOpen||mounted?.manual)
})
const writingView=createWritingView({$,root:document,preserve:navigation.preserveViewport})
const focusSidebar=mountFocusSidebar({root:document,scope:()=>project?.id,blocked:()=>transitionsBlocked(),
  read:(id,file)=>api('read',id,file),list:(id,dir)=>api('list',id,dir)})
const identity=mountProjectIdentity({api:typeof window.notes.projectAppearanceRead==='function'?api:undefined,storage,sidebar:$('tree'),pinnedBefore:$('favorites'),closeProjectMenu:hideProjectMenu,blocked:transitionsBlocked,
  onOpen:file=>openTreeNote(file),onMenu:(button,item)=>bindRowMenu(button,item,{tab:true}),
  onChange:()=>{paintProject();identity.paintPins(project,rel)},notify:notice})
let linkOrigin=null
const quick=mountProjectFinder({
  $,api,tabs,navigation,notify:notice,
  loadNote(file,options){
    // Keep the first writing position across a chain of search results.
    let origin=linkOrigin?.fromSearch?linkOrigin:null
    if(!origin&&draft&&rel&&project&&!failedOpen&&!loading){
      origin={project:project.id,file:rel,mark:tabs.find(project.id,rel)?.mark,fromSearch:true}
    }
    if(origin?.file===file)origin=null
    return loadNote(file,{...options,linkOrigin:origin})
  },
  context:()=>({project,rel,draft,mounted,loading,failedOpen}),
  recents:id=>noteNavigation.recent(id),
  clearFilter:()=>{resetTreeFilter();void drawTree()},
  openReference:(p,file,options)=>sideReference.open(p,file,options),
  allowed:()=>!transitionsBlocked()&&sync(),
  showSource:()=>setEditorMode('split')
})
const templatePicker=createTemplatePicker({
  $,api,parse:text=>md.parse(text,{}),preview:renderTemplatePreview,targetPath:displayPath,
  pending:(id,file)=>tabs.list(id).some(tab=>tab.rel.toLowerCase()===file.toLowerCase()&&tab.draft.dirty)||Boolean(recovery.find(id,file)),
  create:async(id,file)=>{if(project?.id===id)await loadNote(file,{focusTab:'editor'})}
})
const templateManager=createTemplateManager({
  $,api,guardDrafts,getProject:()=>project,
  use:item=>{$('settings').close();templatePicker.open(project,selected,item)}
})
const themePrefs=initThemeSettings({$,refreshNumbering,templates:templateManager,isOtherDialogOpen:templatePicker.isOpen,preserve:navigation.preserveViewport,beforeOpen:()=>{
  if(transitionsBlocked()||composing)return false
  if(!sync())return false
  hideProjectMenu();hideFormat();dismissManagementMenu();writingView.closeMenu()
}})
const jots=mountQuickDrafts({
  $,api,notify:notice,context:()=>({project,parent:selected}),
  allowed:()=>commandState().canCreate&&sync(),
  async chooseProject(){
    const picked=await api('open','first-note')
    if(picked)projects=await api('projects')
    return picked
  },
  async published(target,file){
    if(!project)await openProject(target,{skipLast:true})
    if(project?.id!==target.id)return
    if(!draft)await loadNote(file,{focusTab:'editor'})
    else await drawTree()
  }
})
const discardingDrafts=new Set()
const hasVault=typeof window.notes.draftPut==='function'&&typeof window.notes.draftList==='function'
const backups=new DraftBackups({
  write:(id,file,value)=>hasVault?api('draftPut',id,file,value):true,
  remove:(id,file)=>hasVault?api('draftRemove',id,file):true,
  snapshot:d=>serializeBackup(d,d.images.size?imageRefs(d.text):null),
  onChange:(id,file)=>{if(project?.id===id&&rel===file)paintSaveState()},
  onError:e=>notice('草稿备份未完成：'+errorText(e),'error')
})
const recovery=createRecoveryPanel({
  $,api,guardDrafts,enabled:hasVault,projectName:id=>recoveryProjectName(projects,id),
  onOpen:restoreDraft,onNotice:notice
})
async function restoreDraft(record,value){
  const p=projects.find(x=>x.id===record.project)
  if(!p)throw new Error('该草稿所属项目已不存在。')
  requireSync()
  if(tabs.find(p.id,record.rel)?.draft.dirty)throw new Error('当前已打开同一笔记的草稿，未覆盖现有改动。')
  const restored=fromBackup(value)
  if(p.id!==project?.id)await openProject(p,{skipLast:true})
  if(project?.id!==p.id)throw new Error('未切换至草稿所属项目。')
  await loadNote(record.rel,{recovered:restored})
  if(draft!==restored)throw new Error('暂时无法打开这份草稿，备份仍保留。')
  notice('已恢复草稿，原笔记未被改动。','success')
}
function observeDraft(id,file,d){
  if(hasVault&&d&&id&&file&&!discardingDrafts.has(d))backups.observe(id,file,d,Boolean(recovery.find(id,file)))
}
function errorText(e){return e?.message||'操作未完成。'}
function reportError(e){notice(errorText(e),'error')}
async function api(name,...args){
  const r=await window.notes[name](...args)
  if(!r.ok)throw Object.assign(new Error(r.message),{code:r.code})
  return r.value
}
function node(tag,klass,label){const n=document.createElement(tag);if(klass)n.className=klass;if(label)n.textContent=label;return n}
const visualSync=createVisualSession({
  current:()=>mounted?.kind==='visual'&&draft===mounted.draft?mounted:null,
  blocked:()=>composing,
  getDoc:record=>record.editor.editor.action(ctx=>ctx.get(editorViewCtx).state.doc),
  onChange:()=>navigation.documentChanged(),
  onState:status,
  onError:error=>notice(errorText(error)+' 点击右下角“转换失败”取回文字或撤销修改。','error')
})
function sync(){return visualSync.flush()}
function requireSync(){
  if(!sync())throw new Error('当前修改尚未转换为 Markdown，请先返回编辑器处理。')
}
function noteVisualChange(record){
  if(!visualSync.note(record))return
  paintSaveState()
  paintTabs()
  sideReference?.updateState()
  window.notes.dirty?.(true)
}
function refreshWordStats(){
  if(!draft){wordStats.update(null,'');return}
  if(mounted?.draft===draft){
    if(mounted.kind==='split'){
      const {doc,selection:{main}}=mounted.editor.state
      if(!main.empty){
        wordStats.update(draft,doc.sliceString(main.from,main.to),{selected:true});return
      }
    }else if(mounted.kind==='visual'){
      const selection=mounted.editor.editor.action(ctx=>ctx.get(editorViewCtx).state.selection)
      if(!selection.empty){
        const {doc}=selection.$from
        const content=[]
        doc.nodesBetween(selection.from,selection.to,(part,pos)=>{
          if(part.type.spec.code)return false
          if(part.isBlock)content.push(' ')
          if(part.isText&&!part.marks.some(m=>m.type.spec.code||m.type.name==='noteBareLink'))
            content.push(part.text.slice(Math.max(0,selection.from-pos),Math.min(part.text.length,selection.to-pos)))
        })
        wordStats.update(draft,content.join(''),{selected:true,plain:true});return
      }
    }
  }
  wordStats.update(draft,draft.text)
}
const editorSaves=createEditorSaves({
  context:()=>{
    const {canFlush,canSaveAll}=commandState()
    return {project,rel,draft,canSave:canFlush||canSaveAll}
  },
  tabs,externalChanges,flush:sync,assets:pendingAssets,
  write:(...args)=>api('save',...args),
  onSaving:active=>{saving=active;buttons()},
  onSaved:(p,tab)=>{
    observeDraft(p.id,tab.rel,tab.draft)
    sideReference.reloadIf(p,[tab.rel])
    if(tab.draft===draft)navigation.remember()
  }
})
function hasEdits(d){return Boolean(d&&(d.dirty||d===draft&&visualSync.has(mounted)))}
function commandState(modal=document.querySelector('dialog[open]')){
  return editorCommands({
    busy,saving,imagePending,composing,closingRequested,loading,failedOpen,lightEditor,
    modal,project,draft,dirty:draft?.dirty,
    pending:visualSync.has(mounted),anyDirty:project&&tabs.dirty(project.id).length
  })
}
function paintSaveState(){
  const commands=commandState()
  const dirty=hasEdits(draft),pending=visualSync.has(mounted)
  const failed=visualSync.failed(mounted),error=dirty&&editorSaves.errorFor(draft)
  const backup=$('backup-status'),button=$('status')
  if(button.dataset.confirmed&&(dirty||saving||!draft))clearNotice()
  const state=hasVault&&!pending?backups.stateFor(project?.id,rel,draft):null
  backup.hidden=state!=='saved'&&state!=='failed'
  backup.textContent=state==='failed'?'备份失败':state==='saved'?'本机草稿已备份':''
  backup.dataset.failed=String(state==='failed')
  const unsaved=state==='saved'?'保存到原文件':'● 未保存'
  button.textContent=failed?'● 转换失败':saving?'正在保存…':error?'● 保存失败':dirty?unsaved:draft?'✓ 已保存':'未打开笔记'
  button.dataset.backed=String(state==='saved'&&dirty&&!saving&&!error&&!failed)
  button.disabled=$('save').disabled=!commands.canSave
  $('save-all').disabled=!commands.canSaveAll
  noteTools.updateMode({
    mode:mounted?.kind==='split'?(mounted.sourceOnly?'source':'split'):lightEditor?'split':mode,
    canSwitchMode:commands.canSwitchMode,
    canToggleSource:commands.canFlush&&mounted?.kind==='split'
  })
  $('share-note').hidden=typeof window.notes.noteSharePreview!=='function'
  $('share-note').disabled=!draft||commands.blocked||Boolean(loading||failedOpen)
  $('jot-open').hidden=!jots.enabled||!project
  $('jot-open').disabled=!commands.canCreate
  button.dataset.dirty=String(dirty)
  button.title=failed?'点击取回编辑中的文字或撤销上次修改':error?error+' 点击重试':dirty?'保存到原文件（Ctrl+S / ⌘S）':draft?'改动已保存到 Markdown 原文件。':''
  $('project-new-note').hidden=!project
  $('project-new-note').disabled=!commands.canCreate
}
function status(){
  refreshWordStats()
  const pending=visualSync.has(mounted)
  window.notes.dirty?.(Boolean(tabs.dirty().length||pending||saving||imagePending))
  $('project').disabled=$('open').disabled=busy||saving||Boolean(imagePending)
  observeDraft(project?.id,rel,draft)
  paintSaveState();sideReference?.updateState()
  paintTabs();queueNativeToolsState()
  $('export-note').disabled=!window.notes.exportDocument||!draft||busy||saving||Boolean(loading||failedOpen||exporting)
  const external=draft&&externalChanges.get(draft)
  $('external-note-check').hidden=!external
  $('external-note-check').textContent=external==='changed'?'比较磁盘版本':'原文件有变动 · 查看'
  $('external-note-check').disabled=busy||saving||Boolean(loading||failedOpen)
  $('read-note').disabled=!draft||busy||saving||Boolean(loading||failedOpen)
}
function buttons(){
  $('project').disabled=busy||saving||Boolean(imagePending);$('open').disabled=$('project').disabled
  $('paragraph-button').disabled=!draft||busy||Boolean(loading||failedOpen)
  $('note-properties-trigger').disabled=!window.notes.notePropertiesRead||!draft||busy||Boolean(loading||failedOpen)
  $('note-bookmarks-trigger').disabled=!draft||busy||Boolean(loading||failedOpen)
  $('format').disabled=!draft||busy||Boolean(loading||failedOpen)
  $('outline-toggle').disabled=!draft||lightEditor||Boolean(mounted?.manual)||busy||Boolean(loading||failedOpen)
  status()
}
async function run(fn){
  if(busy||saving||imagePending)return
  busy=true;buttons()
  try { await fn() } catch(e){reportError(e)}
  finally {busy=false;buttons()}
}
function transitionsBlocked(){return commandState().blocked}
function currentTabs(){return tabs.list(project?.id)}
const tabList=createNoteList($('tabs'),{
  key:({tab})=>tab.id,
  variant:({tab,suffix})=>tab.rel+'\0'+suffix,
  build({tab,suffix}){
    const name=tab.rel.split('/').at(-1)
    const holder=node('div','paper-tab')
    const open=node('button','tab-open');open.type='button';open.dataset.tabId=tab.id
    open.append(icon('file'),noteLabel(name,'tab-name'))
    if(suffix)open.append(node('span','tab-suffix',suffix))
    open.onclick=()=>openTreeNote(tab.rel,true)
    bindRowMenu(open,{type:'file',rel:tab.rel,name},{tab:true})
    const close=node('button','tab-close');close.type='button';close.dataset.tabId=tab.id
    close.setAttribute('aria-label','关闭 '+tab.rel);close.title='关闭 '+tab.rel
    close.append(icon('close'))
    close.onclick=()=>closeTab(tab)
    holder.append(open,close)
    return holder
  },
  update(holder,{tab,dirty}){
    const active=tab.rel===rel
    const [open,close]=holder.children
    const label=open.querySelector('.tab-name')
    if(holder.dataset.active!==String(active)){
      holder.dataset.active=String(active)
      if(active){open.setAttribute('aria-current','page');label.id='doc-name'}
      else{open.removeAttribute('aria-current');label.removeAttribute('id')}
      open.title=active?displayPath(project,tab.rel):tab.rel
    }
    const description='打开笔记：'+tab.rel+(dirty?'，未保存':'')
    if(open.getAttribute('aria-label')!==description)open.setAttribute('aria-label',description)
    if(dirty&&!close.dataset.dirty){
      close.dataset.dirty='true'
      close.prepend(node('span','dirty-dot'))
    }else if(!dirty&&close.dataset.dirty){
      delete close.dataset.dirty
      close.querySelector('.dirty-dot').remove()
    }
  }
})
function paintTabs(){
  const rows=currentTabs(),container=$('tabs')
  const signature=JSON.stringify([project?.id,rel,rows.map(t=>[t.id,t.rel,hasEdits(t.draft)])])
  if(tabSignature===signature)return
  tabSignature=signature
  const previous=container.querySelector('[data-active=true]')
  const focus=document.activeElement?.closest('[data-tab-id]')
  container.hidden=!rows.length
  $('note-strip').hidden=!rows.length
  tabList.render(project?.id,rows.map(tab=>({tab,suffix:tabCaption(tab,rows),dirty:hasEdits(tab.draft)})))
  if(focus&&document.activeElement!==focus){
    const buttons=Array.from(container.querySelectorAll('[data-tab-id]'))
    buttons.find(b=>b.dataset.tabId===focus.dataset.tabId&&b.className===focus.className)?.focus({preventScroll:true})
  }
  const item=container.querySelector('[data-active=true]')
  if(item&&item!==previous)revealTab(container,item)
}
$('tabs').addEventListener('wheel',event=>{
  const strip=event.currentTarget
  if(event.ctrlKey||event.shiftKey||event.deltaX||strip.scrollWidth<=strip.clientWidth)return
  event.preventDefault()
  strip.scrollLeft+=event.deltaY*(event.deltaMode===1?24:1)
},{passive:false})
// The sidebar and caption actions can resize the tab strip without changing the window.
new ResizeObserver(([{target}])=>{
  if(target.scrollWidth>target.clientWidth)revealTab(target,target.querySelector('[data-active=true]'))
}).observe($('tabs'))
function revealTab(container,item){
  if(!item)return
  // offsetWidth and offsetLeft round separately at fractional display scales.
  const tab=item.getBoundingClientRect(),strip=container.getBoundingClientRect()
  const curve=parseFloat(getComputedStyle(container).getPropertyValue('--tab-curve'))||0
  const delta=tabScrollDelta(tab,strip,curve)
  if(delta)container.scrollLeft+=delta
}
function guardDrafts({title,files,confirm,cancel='返回编辑',danger=false},action){
  if($('draft-guard').open)return
  $('draft-guard-title').textContent=title
  $('draft-guard-files').replaceChildren(...files.map(file=>node('li','',file)))
  $('draft-cancel').textContent=cancel
  $('draft-confirm').textContent=confirm
  $('draft-confirm').classList.toggle('danger',danger)
  guardAction=action
  $('draft-guard').showModal();$('draft-cancel').focus()
}
$('draft-guard').addEventListener('keydown',e=>{
  if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault()
})
// The second press of a double click can land on the new dialog or its backdrop.
$('draft-guard').addEventListener('mousedown',e=>{if(e.detail>1)e.preventDefault()})
$('draft-cancel').onclick=()=>$('draft-guard').close()
$('draft-confirm').onclick=e=>{
  if(e.detail>1||!$('draft-guard').open)return
  const fn=guardAction;guardAction=null;$('draft-guard').close();fn?.()
}
$('draft-guard').addEventListener('close',()=>{if(!$('draft-guard').open)guardAction=null})
function paintProject(){
  const b=$('project')
  const n=(project&&identity.displayName?.(project))||project?.name||'未打开项目'
  $('project-head').disabled=!project||busy
  const others=projects.filter(p=>p.id!==project?.id&&(identity.displayName?.(p)||p.name)===n)
  const destination=project?displayPath(project,selected):''
  $('project-name').textContent=n
  $('project-root').textContent=project?projectLocation(project.root,selected,others.map(p=>p.root)):'选一个本地文件夹开始'
  $('project-root').hidden=Boolean(project&&!selected&&!others.length)
  $('project-root').title=project?.root||''
  $('project-head').title=project?'选择项目根目录 · '+project.root:'选择项目根目录'
  $('project-head').setAttribute('aria-description',destination?'当前目录 '+destination:'')
  $('project-new-note').title='新建笔记（Ctrl+N / ⌘N）'+(destination?' · '+destination:'')
  b.setAttribute('aria-label',project?'切换项目：'+n:'切换项目')
  b.title=project?.root||'切换项目'
  identity.paint(project)
}
function hideProjectMenu(focus=false){
  $('project-menu').hidden=true;$('project').setAttribute('aria-expanded','false')
  if(focus)$('project').focus()
}
function showProjectMenu(){
  const choices=$('project-list')
  choices.replaceChildren(...projects.map(p=>{
    const b=node('button','project-choice');b.type='button';b.title=p.root
    const label=node('span');label.append(node('strong','',identity.displayName?.(p)||p.name),node('small','',p.root))
    b.append(node('span','badge',p.name.slice(0,1).toUpperCase()),label)
    identity.badge(b.querySelector('.badge'),p)
    if(typeof window.notes.projectAppearanceRead==='function'&&p.id!==project?.id)void identity.load(p).then(()=>{
      if(!b.isConnected||$('project-menu').hidden)return
      label.firstElementChild.textContent=identity.displayName?.(p)||p.name
      identity.badge(b.querySelector('.badge'),p)
    }).catch(()=>{})
    if(p.id===project?.id){b.setAttribute('aria-current','true');b.append(icon('check'))}
    b.onclick=()=>{hideProjectMenu(true);requestProject(p)}
    return b
  }))
  $('project-menu').hidden=false;$('project').setAttribute('aria-expanded','true')
  ;(choices.querySelector('[aria-current="true"]')||choices.firstElementChild||$('open')).focus()
}
$('project').onclick=()=>{if($('project-menu').hidden)showProjectMenu();else hideProjectMenu()}
document.addEventListener('pointerdown',e=>{if(!$('project-menu').hidden&&!$('project-menu').contains(e.target)&&!$('project').contains(e.target))hideProjectMenu()})
$('project-menu').addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();hideProjectMenu(true);return}
  if(!['ArrowUp','ArrowDown'].includes(e.key))return
  e.preventDefault()
  const list=[...$('project-menu').querySelectorAll('button')],i=list.indexOf(document.activeElement)
  list[(i+(e.key==='ArrowDown'?1:-1)+list.length)%list.length]?.focus()
})
function requestProject(p){
  if(!p||p.id===project?.id||transitionsBlocked())return
  if(!sync())return
  const rows=project?tabs.dirty(project.id):[]
  const go=()=>void run(()=>openProject(p))
  if(rows.length)guardDrafts({title:'当前项目有未保存的笔记',files:rows.map(t=>t.rel),confirm:'保留草稿并切换'},go)
  else go()
}
function navigateHistory(delta){
  if(!project||transitionsBlocked()||loading)return
  const target=noteNavigation.peek(project.id,delta)
  if(target)void loadNote(target.rel,{historyIndex:target.index,bookmark:target.bookmark})
}
function paintFavorites(){
  const rows=noteNavigation.favorites(project?.id)
  $('favorites').hidden=!rows.length;$('favorite-count').textContent=String(rows.length)
  $('favorite-rows').replaceChildren(...rows.map(file=>{
    const item={type:'file',rel:file,name:file.split('/').at(-1)}
    const button=node('button','favorite-row');button.type='button'
    button.setAttribute('aria-label','收藏：'+file);button.setAttribute('aria-current',String(file===rel))
    button.title='收藏：'+file
    const copy=node('span','favorite-copy')
    copy.append(noteLabel(item.name,'','strong'),node('small','',parentOf(file)||'项目根目录'))
    button.append(icon('star'),copy);button.onclick=()=>openTreeNote(file)
    bindRowMenu(button,item,{tab:true})
    return button
  }))
}
async function revealItem(p,file,kind){
  if(!p)return
  try{await api('reveal',p.id,file,kind)}
  catch(e){reportError(e)}
}
async function locateInTree(p,file){
  if(!p||p.id!==project?.id)return
  if(currentTreeQuery())resetTreeFilter()
  writingView.setFocus(false)
  selected=parentOf(file)
  for(let folder=selected;folder;folder=parentOf(folder))expanded.add(folder)
  await drawTree()
  if(project?.id!==p.id)return
  const row=[...$('tree-files').querySelectorAll('.row')].find(b=>b.title===file)
  if(!row){notice('这篇笔记已找不到，请检查实际目录。');return}
  row.scrollIntoView({block:'nearest'});row.focus({preventScroll:true})
}
async function copyNoteLink(p,file){
  const link=p?.id===project?.id&&rel?makeNoteLink(rel,file):null
  if(!link){notice('先打开要插入链接的笔记。');return}
  try{await api('copyText',link);notice('已复制 Markdown 笔记链接','success')}
  catch(e){reportError(e)}
}
$('project-reveal').onclick=()=>{
  const p=project;hideProjectMenu(true)
  if(p)void revealItem(p,'','dir')
}
function treeButton(label,symbol,depth,current,click,open,target=false){
  const b=node('button','row');b.type='button';b.style.paddingLeft=(6+depth*15)+'px'
  b.setAttribute('aria-current',String(current))
  b.dataset.target=String(target)
  if(open!==undefined)b.setAttribute('aria-expanded',String(open))
  b.append(open===undefined?node('span'):icon(open?'down':'right','disclosure'),
    icon(symbol==='file'?'file':symbol==='folder-open'?'tree-folder-open':'tree-folder','file-icon'),
    symbol==='file'?noteLabel(label,'tree-label'):node('span','tree-label',label))
  b.title=label;b.onclick=click;return b
}
let treeFilterTimer,treeFilterProject=null
const treeFilterInput=$('tree-filter-query'),treeFilterStatus=$('tree-filter-status')
const currentTreeQuery=()=>treeFilterInput.value.trim()
function resetTreeFilter(){
  clearTimeout(treeFilterTimer)
  treeFilterInput.value=''
  treeFilterStatus.hidden=true
  $('tree-filter-clear').hidden=true
}
treeFilterInput.addEventListener('input',()=>{
  clearTimeout(treeFilterTimer)
  treeFilterTimer=setTimeout(()=>{void drawTree()},145)
})
treeFilterInput.addEventListener('keydown',event=>{
  if(event.isComposing)return
  if(event.key==='Escape'&&currentTreeQuery()){
    event.preventDefault();event.stopPropagation();resetTreeFilter();void drawTree()
  }
  if(event.key==='Enter'&&currentTreeQuery()&&$('tree-files').dataset.query===currentTreeQuery()){
    const first=$('tree-files').querySelector('[data-matching-note]')
    if(first){event.preventDefault();first.click()}
  }
})
$('tree-filter-clear').onclick=()=>{resetTreeFilter();treeFilterInput.focus();void drawTree()}
const treeList=createNoteList($('tree-files'),{
  key:item=>item.message??item.rel,
  variant:item=>item.type+':'+item.filtered+':'+item.open,
  build(item){
    if(item.message)return item.message
    const {name,type,depth,filtered,open}=item
    const dir=type==='dir'
    const symbol=dir?(open||filtered?'folder-open':'folder'):'file'
    const row=treeButton(name,symbol,depth,false,()=>{
      if(!dir)return openTreeNote(item.rel)
      if(busy)return
      selected=item.rel
      if(filtered){
        for(const el of $('tree-files').children)el.dataset.target=String(el===row)
        paintProject()
        return
      }
      if(open)expanded.delete(item.rel);else expanded.add(item.rel)
      void drawTree()
    },open)
    row.title=item.rel
    if(filtered&&!dir)row.dataset.matchingNote=''
    bindRowMenu(row,item)
    return row
  },
  update(row,item){
    if(item.message)return
    const active=String(item.type==='file'&&item.rel===rel)
    const target=String(item.type==='dir'&&item.rel===selected)
    if(row.getAttribute('aria-current')!==active)row.setAttribute('aria-current',active)
    if(row.dataset.target!==target)row.dataset.target=target
  }
})
function paintTreeRows(projectId,rows){
  const container=$('tree-files')
  const previous=container.querySelector('[aria-current=true]')
  treeList.render(projectId,rows)
  positionMarker(previous,container.querySelector('[aria-current=true]'),true)
}
async function drawTree(){
  const epoch=++treeEpoch,p=project;paintProject();paintFavorites();queueNativeToolsState();identity.paintPins(p,rel)
  $('project-reveal').hidden=!p
  $('tree-filter').hidden=!p||typeof window.notes.notePaths!=='function'
  if(treeFilterProject!==p?.id){treeFilterProject=p?.id;resetTreeFilter()}
  const resultList=$('tree-files'),query=currentTreeQuery()
  resultList.dataset.query=''
  $('tree-filter-clear').hidden=!query
  treeFilterStatus.hidden=!query
  if(!p){treeList.clear(node('div','empty','打开文件夹后，原有目录和笔记会显示在这里。'));return}
  const rowsToShow=[]
  if(query){
    treeFilterStatus.textContent='正在搜索当前项目…'
    try{
      const indexed=await api('notePaths',p.id)
      if(epoch!==treeEpoch||query!==currentTreeQuery())return
      const {rows,count,truncated}=filteredNoteTree(indexed.paths,query)
      if(rows.length)paintTreeRows(p.id,rows.map(item=>({...item,filtered:true})))
      else treeList.clear(quick.noFiles(query))
      resultList.dataset.query=query
      treeFilterStatus.textContent=count+' 篇匹配'+(truncated?'，仅显示前 320 篇':'')+(indexed.truncated?' · 项目过大，索引不完整':'')
    }catch(e){
      if(epoch===treeEpoch&&query===currentTreeQuery()){
        treeFilterStatus.textContent='暂时无法搜索此项目。'
        treeList.clear(node('div','empty',errorText(e)))
      }
    }
    return
  }
  async function walk(folder,depth) {
    let list
    try { list=await api('list',p.id,folder) }
    catch(e){
      const offline=node('div','empty',errorText(e))
      if(!folder&&['ENOENT','ENOTDIR'].includes(e.code)&&window.notes.projectRelinkPreview){
        const recover=node('button','btn root-relink','重新定位项目');recover.type='button'
        recover.onclick=()=>void showProjectRelink(p);offline.append(recover)
      }
      rowsToShow.push({message:offline});return
    }
    if(epoch!==treeEpoch)return
    if(folder===''&&!list.length)rowsToShow.push({message:node('div','empty','空目录。可以新建文件夹或笔记。')})
    for(const item of list){
      const open=item.type==='dir'?expanded.has(item.rel):undefined
      rowsToShow.push({...item,depth,open})
      if(open)await walk(item.rel,depth+1)
      if(epoch!==treeEpoch)return
    }
  }
  await walk('',0)
  if(epoch===treeEpoch)paintTreeRows(p.id,rowsToShow)
}
$('project-head').onclick=()=>{
  if(transitionsBlocked()||!project)return
  selected='';void drawTree()
}
const rootFolder=()=>(project?{type:'dir',rel:'',name:project.name}:null)
$('project-head').oncontextmenu=e=>{
  const item=rootFolder()
  if(item){e.preventDefault();openManagementMenu(item,$('project-head'),e.clientX,e.clientY,{root:true})}
}
$('project-head').onkeydown=e=>{
  const item=rootFolder()
  if(item&&(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10')){
    e.preventDefault()
    const rect=$('project-head').getBoundingClientRect()
    openManagementMenu(item,$('project-head'),rect.left+14,rect.bottom,{root:true})
  }
}
function paintLoad(){
  const standby=Boolean(loading||failedOpen)
  $('editor').inert=standby
  $('outline').inert=standby
  $('find-bar').inert=standby
  $('editor-stage').setAttribute('aria-busy',String(Boolean(loading)))
  if(!loading)$('note-loading').hidden=true
  $('note-error').hidden=!failedOpen
  if(failedOpen)$('note-error-info').textContent=failedOpen.file.split('/').at(-1)+'：'+failedOpen.message
  buttons()
}
function cancelOpen(){
  renderQueue.cancel();openSequence.clear();clearTimeout(openTimer);loading=null;failedOpen=null;paintLoad()
}
function openTreeNote(file,focusTab=false,options={}){
  if(transitionsBlocked()||loading?.rel===file)return
  if(!loading&&!failedOpen&&file===rel)return
  void loadNote(file,{...options,focusTab})
}
function closeTab(tab){
  if(!tab||transitionsBlocked()||!currentTabs().includes(tab))return
  if(!sync())return
  const remove=()=>{
    const p=project.id,isActive=tab.rel===rel
    if(!isActive){
      if(loading?.rel===tab.rel||failedOpen?.file===tab.rel)cancelOpen()
      tabs.close(p,tab);status();focusActiveTab();return
    }
    cancelOpen();navigation.unmount({clear:true})
    tabs.close(p,tab);draft=null;rel='';setLinkOrigin(null)
    const next=tabs.active(p)
    if(next)void loadNote(next.rel,{focusTab:true})
    else{reading.set(p,null);void paintEditor();void drawTree();$('project').focus()}
  }
  if(tab.draft.dirty)guardDrafts({title:'这篇笔记还有未保存的改动',files:[tab.rel],confirm:'放弃并关闭',danger:true},()=>{
    if(!hasVault){remove();return}
    const id=project.id,file=tab.rel,d=tab.draft
    discardingDrafts.add(d)
    void run(async()=>{
      if(!await backups.discard(id,file))throw new Error('未能删除草稿备份，笔记仍保持打开。')
      if(project?.id===id&&currentTabs().includes(tab))remove()
    }).finally(()=>{
      discardingDrafts.delete(d)
      if(project?.id===id&&currentTabs().includes(tab))observeDraft(id,file,d)
    })
  })
  else remove()
}
function focusActiveTab(){ $('tabs').querySelector('[aria-current="page"]')?.focus({preventScroll:true}) }
$('note-retry').onclick=()=>{const retry=failedOpen;if(retry)void loadNote(retry.file,retry.options)}
$('note-return').onclick=()=>{cancelOpen();if(mounted)focusEditor(mounted)}
async function openProject(p,{skipLast=false,waitForLast=false}={}){
  if(!p||p.id===project?.id)return
  if(!sync())return
  navigation.remember();cancelOpen();setLinkOrigin(null);sideReference.close();quick.reset()
  if(project)trees.set(project.id,{selected,expanded})
  navigation.unmount({clear:true})
  project=p;rel='';draft=null;mode='visual'
  $('editor').inert=true
  try{await identity.load?.(p)}
  finally{$('editor').inert=false}
  void refreshCitations(p.id).then(()=>{
    if(project?.id===p.id&&mounted?.kind==='split'&&!mounted.manual&&!mounted.sourceOnly&&/\[@/.test(draft?.text??'')){
      const paper=$('preview')
      if(paper)renderQueue.schedule({record:mounted,paper,text:draft.text})
    }
  }).catch(()=>{})
  selected=trees.get(p.id)?.selected??''
  expanded=trees.get(p.id)?.expanded??new Set([''])
  try{localStorage.setItem('activeProject',p.id)}catch{}
  await paintEditor();void drawTree()
  const prior=tabs.active(p.id)
  const bookmark=prior?.mark??(!tabs.hasSession(p.id)?reading.get(p.id):null)
  if(!skipLast&&(prior||bookmark)){
    const restoring=loadNote(prior?.rel??bookmark.rel,{bookmark,quietMissing:true})
    if(waitForLast)await restoring
  }
}
async function loadNote(file,options={}){
  if(!project||!sync())return
  imageViewer.reset()
  const record=!options.recovered?recovery.find(project.id,file):null
  if(record&&!tabs.find(project.id,file)?.draft.dirty){recovery.open(record);return}
  renderQueue.cancel();if(!options.departureCaptured)navigation.remember()
  navigation.unmount({clear:true})
  const ticket=openSequence.begin(project.id,file)
  failedOpen=null;loading=ticket;clearTimeout(openTimer)
  $('loading-name').textContent=file.split('/').at(-1)
  paintLoad()
  if($('note-loading').hidden)openTimer=setTimeout(()=>{if(openSequence.isCurrent(ticket))$('note-loading').hidden=false},150)
  const current=()=>openSequence.isCurrent(ticket)&&project?.id===ticket.project
  let focusAfterLoad=null
  let prior=tabs.find(ticket.project,file)
  try{
    const result=options.recovered||prior?.draft.dirty?null:await api('read',ticket.project,file)
    if(!current())return
    if(result?.rel&&result.rel!==file){
      file=result.rel;prior=tabs.find(ticket.project,file)
      const pending=recovery.find(ticket.project,file)
      if(pending&&!prior?.draft.dirty){
        if(mounted&&draft)navigation.mount(null,{preserve:true})
        recovery.open(pending);return
      }
    }
    const kept=prior?.draft.dirty
    clearNotice()
    const history=Number.isInteger(options.historyIndex)
    const bookmark=history||options.linkReturn?(options.bookmark??prior?.mark??null):(prior?.mark??options.bookmark??null)
    const nextMode=options.recovered?.mode??prior?.draft.mode??(bookmark?(bookmark.view==='visual'?'visual':'split'):mode)
    const nextDraft=options.recovered??(kept?prior.draft:new Draft(result))
    nextDraft.setMode(nextMode)
    tabs.open(ticket.project,file,nextDraft)
    rel=file;selected=parentOf(file);draft=nextDraft;mode=nextMode
    if(/\[@/.test(draft.text)&&!bibliographies.has(ticket.project)){
      try{await refreshCitations(ticket.project)}catch(err){if(current())notice('文献库读取失败：'+errorText(err),'error')}
      if(!current())return
    }
    if(!currentTreeQuery())for(let folder=selected;folder;folder=parentOf(folder))expanded.add(folder)
    await paintEditor(bookmark)
    if(current()){
      noteNavigation.visit(ticket.project,file,options.historyIndex)
      void drawTree()
      if(options.focusTab==='editor'&&mounted)focusAfterLoad=mounted
      else if(options.focusTab)focusActiveTab()
      setLinkOrigin(options.linkOrigin??null)
      if(options.heading&&!jumpToHeading(options.heading))notice(headingMissing(options.heading))
      if(options.linkReturn)restoreLinkScroll(options.linkReturn)
    }
  }catch(e){
    if(!current())return
    if(options.quietMissing&&['ENOENT','ENOTDIR','INVALID'].includes(e.code)){
      if(prior)tabs.close(ticket.project,prior)
      reading.set(ticket.project,null);notice('上次打开的笔记已找不到，已返回项目目录。')
      const next=tabs.active(ticket.project)
      if(next){void loadNote(next.rel,{quietMissing:true});return}
    }else failedOpen={file,message:errorText(e),options}
    if(mounted&&draft)navigation.mount(null,{preserve:true})
  }finally{
    if(current()){
      openSequence.clear();clearTimeout(openTimer);loading=null;paintLoad()
      // The editor is inert until paintLoad completes. Focus only the winning
      // request and never pull focus out of a new modal.
      if(focusAfterLoad&&focusAfterLoad===mounted&&!failedOpen&&!document.querySelector('dialog[open]')){
        focusEditor(focusAfterLoad)
      }
    }
  }
}
function assetFor(p,file,url,d=draft){
  const found=d?.images.get(url)
  if(found)return Promise.resolve(found.preview)
  if(!p||!file)return Promise.resolve('')
  return api('image',p.id,file,url).catch(()=>'')
}
function renderSafeMarkdown(root,text,mathBudget=220,mathOutput='htmlAndMathml',plotPositions=false,noteBibliography=[],renderEnv={}){
  const env={...renderEnv,plotPositions,noteBibliography},tokens=md.parse(text,env)
  root.innerHTML=DOMPurify.sanitize(md.renderer.render(tokens,md.options,env),{FORBID_TAGS:['style','iframe','svg','math'],FORBID_ATTR:['style','srcset']})
  // Only on-screen papers need a horizontal scrollport. Printed tables reflow.
  if(root.classList.contains('paper'))for(const table of root.querySelectorAll('table')){
    const wrap=node('div','note-table-scroll')
    table.replaceWith(wrap)
    wrap.append(table)
  }
  for(const el of root.querySelectorAll('[data-note-math]')){
    const original=el.textContent
    const html=mathBudget-->0?typesetMath(original,el.dataset.noteMath==='block',mathOutput):null
    if(html)el.innerHTML=html
    else{
      el.classList.add('note-math-source')
      el.title='公式原文'
    }
  }
  applyCodePresentation(root,codePrefs.get())
  applyImageSizing(root,text)
  return tokens
}
function renderTemplatePreview(root,text){
  renderSafeMarkdown(root,text)
  const relative=value=>value&&!/^(?:[a-z][a-z\d+.-]*:|[#/])/i.test(value)
  let hasRelative=[...root.querySelectorAll('a[href]')].some(a=>relative(a.getAttribute('href')))
  for(const img of root.querySelectorAll('img')){
    hasRelative||=Boolean(relative(img.dataset.noteImage))
    img.replaceWith(node('span','template-missing-img','〔图片：'+(img.alt||'创建后查看')+'〕'))
  }
  if(!text)root.append(node('p','template-empty','空白笔记，创建后可继续编辑。'))
  return hasRelative
}
const previewAssets=createPreviewImageCache({load:(id,file,ref,known)=>api('imagePreview',id,file,ref,known)})
const imageAssignments=new WeakMap()
function showPreviewImage(img,p,file,d,live,refresh=false){
  const ref=img.dataset.noteImage
  const request=live&&p&&file&&!d?.images.has(ref)?previewAssets.resolve(p.id,file,ref,{refresh}):assetFor(p,file,ref,d)
  imageAssignments.set(img,request)
  void request.then(url=>{
    if(imageAssignments.get(img)!==request||!img.isConnected||draft!==d||project!==p||rel!==file)return
    if(url){if(img.getAttribute('src')!==url)setLocalImageSource(img,url,d?.images.get(ref)?.geometry)}
    else if(refresh)img.removeAttribute('src')
  }).catch(()=>{})
}
function previewInto(root,text,mathBudget){
  const p=project,file=rel,d=draft
  const live=root.id==='preview'&&!mounted?.manual
  const tokens=renderSafeMarkdown(root,text,mathBudget,'htmlAndMathml',live,bibliographies.get(p?.id))
  applyHeadingNumbers(root,numberHeadings.checked&&!mounted?.manual)
  foldPreview(root)
  imageViewer.bindPreview(root,{resolve:ref=>assetFor(p,file,ref,d),
    isCurrent:()=>draft===d&&project===p&&rel===file})
  for(const img of root.querySelectorAll('[data-note-image]')){
    img.removeAttribute('src')
    showPreviewImage(img,p,file,d,live&&typeof window.notes.imagePreview==='function')
  }
  if(p&&file&&text.includes('inspiration:include'))
    decorateReferences(root,{projectId:p.id,path:file,text},!mounted?.manual&&Boolean(mounted),()=>draft===d&&project===p&&rel===file&&(mounted?.manual||d.text===text))
  return live?headingChoices(tokens):[]
}
function imageRefs(text){
  const urls=new Set()
  function visit(tokens){
    for(const t of tokens){
      if(t.type==='image')urls.add(t.attrGet('src'))
      if(t.children)visit(t.children)
    }
  }
  visit(md.parse(text,{}));return urls
}
function pendingAssets(d,text){
  return d.images.size?stagedPayload(d.images,imageRefs(text)):[]
}
function fileTransfer(e){return e.clipboardData||e.dataTransfer}
function droppedFiles(e){return [...(fileTransfer(e)?.files||[])]}
function captureInsertion(record,e){
  const pos=e.type==='drop'?{left:e.clientX,top:e.clientY}:null
  const alt=typeof e.alt==='string'&&/^[\p{L}： ]{1,30}$/u.test(e.alt)?e.alt:''
  if(record.kind==='split'){
    const editor=record.editor,state=editor.state
    const index=pos?editor.posAtCoords({x:pos.left,y:pos.top}):state.selection.main.head
    return (batch)=>{
      if(pos&&(editor.state.doc!==state.doc||index==null))return false
      const at=editor.state.doc===state.doc&&index!=null?index:editor.state.selection.main.head
      const before=at>0&&editor.state.doc.sliceString(at-1,at)!=='\n'?'\n\n':''
      const after=at<editor.state.doc.length?'\n\n':''
      const insert=before+batch.map(a=>'!['+alt+']('+a.src+')').join('\n\n')+after
      const proposed=editor.state.doc.replace(at,at,editor.state.toText(insert)).toString()
      const refs=imageRefs(proposed)
      if(!batch.every(a=>refs.has(a.src)))throw new Error('请将图片插入普通正文，而不是代码块或链接中。')
      editor.dispatch({changes:{from:at,insert},selection:{anchor:at+insert.length},scrollIntoView:true,userEvent:'input.paste',annotations:e.type==='stamp'?isolateHistory.of('full'):undefined})
      editor.focus()
    }
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state
    const location=pos?view.posAtCoords(pos)?.pos:state.selection.head
    return (batch)=>{
      if(pos&&(view.state.doc!==state.doc||location==null))return false
      const at=view.state.doc===state.doc&&location!=null?location:view.state.selection.head
      const $at=view.state.doc.resolve(at)
      const nodeType=view.state.schema.nodes.image
      if(!nodeType||$at.parent.type.spec.code)throw new Error('请将图片插入普通正文，而不是代码块中。')
      const images=batch.map(a=>nodeType.create({src:a.src,alt}))
      const tr=view.state.tr.insert(at,images)
      if(!tr.docChanged)throw new Error('这个位置不能插入图片。')
      view.dispatch(tr.scrollIntoView());view.focus()
    }
  })
}
async function addImages(e){
  const files=droppedFiles(e)
  if(!files.length)return
  e.preventDefault();e.stopImmediatePropagation()
  try{await stageEditorImages(files,e)}catch(err){reportError(err)}
}
async function stageEditorImages(files,e={type:'annotation'}){
  if(!mounted||busy||saving||imagePending||closingRequested||loading||failedOpen)throw new Error('请打开笔记，等当前操作完成后再插入图片。')
  const record=mounted,d=draft
  const apply=e.insert??captureInsertion(record,e)
  imagePending=d;status()
  let batch=[]
  try{
    batch=await prepareImages(files,d.images)
    if(mounted!==record||draft!==d)throw new Error('编辑区域已切换，请重新插入图片。')
    for(const a of batch)d.images.set(a.src,a)
    if(apply(batch)===false)throw new Error(e.type==='drop'?'拖放位置已变化，请把图片重新拖到正文。':'原表已变更，请关闭窗口后重新出图。')
    if(record.kind==='visual')sync()
    notice(batch.length===1?'已插入图片，保存后写入本地。':'已插入 '+batch.length+' 张图片，保存后写入本地。')
  }catch(err){
    for(const a of batch)d.images.delete(a.src)
    throw err
  }finally{imagePending=null;status()}
}
const noteDragFormat='application/x-inspiration-note'
let noteDrag=null
const isNoteDrag=e=>Boolean(e.dataTransfer?.types.includes(noteDragFormat))
function noteLinkCount(text,href){
  return md.parse(text,{}).reduce((sum,t)=>sum+(t.children?.filter(x=>x.type==='link_open'&&x.attrGet('href')===md.normalizeLink(href)).length??0),0)
}
$('editor').addEventListener('dragover',e=>{
  if(!isNoteDrag(e))return
  e.preventDefault();e.stopImmediatePropagation()
  e.dataTransfer.dropEffect=noteDrag&&mounted&&project?.id===noteDrag.project&&!transitionsBlocked()?'copy':'none'
},true)
$('editor').addEventListener('drop',e=>{
  if(!isNoteDrag(e))return
  e.preventDefault();e.stopImmediatePropagation()
  const record=mounted,drag=noteDrag;noteDrag=null
  try{
    if(!record||transitionsBlocked()||loading||failedOpen)throw new Error('请先打开可编辑笔记。')
    const raw=e.dataTransfer.getData(noteDragFormat)
    if(raw.length>6000)throw new Error('拖入的笔记无效。')
    const link=formatDroppedNote(JSON.parse(raw),{project:project?.id,file:rel},drag)
    if(record.kind==='visual'){
      record.editor.editor.action(ctx=>{
        const view=ctx.get(editorViewCtx),pos=view.posAtCoords({left:e.clientX,top:e.clientY})?.pos
        if(pos==null||!view.dom.contains(e.target))throw new Error('请把链接拖到正文文字区域。')
        const at=view.state.doc.resolve(pos)
        if(!at.parent.inlineContent||at.parent.type.spec.code||at.marks().some(m=>m.type.name==='link'))throw new Error('此处不能插入笔记链接。')
        const mark=view.state.schema.marks.link.create({href:link.href})
        view.dispatch(closeHistory(view.state.tr).insert(pos,view.state.schema.text(link.label,[mark])).scrollIntoView())
        view.focus()
      })
      sync()
    }else{
      const ed=record.editor,at=ed.posAtCoords({x:e.clientX,y:e.clientY})
      if(at==null||!ed.dom.contains(e.target)||ed.state.doc.length>600000)throw new Error('请把链接拖到普通正文区域。')
      const text=ed.state.doc.toString(),next=text.slice(0,at)+link.markdown+text.slice(at)
      if(noteLinkCount(next,link.href)<=noteLinkCount(text,link.href))throw new Error('此处不能插入笔记链接。')
      ed.dispatch({changes:{from:at,insert:link.markdown},selection:{anchor:at+link.markdown.length},annotations:isolateHistory.of('full'),userEvent:'input.drop',scrollIntoView:true})
      ed.focus()
    }
    notice('已插入笔记链接','success')
  }catch(err){reportError(err)}
},true)
for(const name of ['paste','drop'])$('editor').addEventListener(name,e=>void addImages(e),true)
mountRichPaste({root:$('editor'),current:()=>mounted,
  blocked:()=>transitionsBlocked()||loading||failedOpen||composing,
  onChange:()=>sync(),notify:notice
})
window.addEventListener('dragover',e=>{
  if(e.dataTransfer?.types.includes('Files'))e.preventDefault()
})
window.addEventListener('drop',e=>{
  if(e.dataTransfer?.types.includes('Files'))e.preventDefault()
})
function unsupported(text){
  const tokens=rawScan.parse(text,{})
  return (/\[\^|\[toc\]|^(?:---|\+\+\+)/i.test(text)&&hasDocumentBlocks(md.parse(text,{}),{includeFootnotes:false}))
    || tokens.some(t=>t.type==='html_block'&&!isMarkdownComment(t.content)||t.type==='note_stable_anchor'&&!t.meta?.valid||t.children?.some(c=>c.type==='html_inline'&&!isMarkdownComment(c.content)))
}
async function destroyEditor(){
  imageViewer.reset();linkPeek.hide()
  visualSync.cancel();renderQueue.cancel();const old=mounted;mounted=null
  inNoteBookmarks.refresh?.()
  if(old?.kind==='visual')await old.editor.destroy().catch(()=>{})
  else if(old?.kind==='split'){old.chapterSync?.destroy();old.editor.destroy()}
}
function visualFallback(host){
  $('read-only-badge').hidden=false
  const paper=node('article','paper');previewInto(paper,draft.text);host.replaceChildren(paper)
}
function emptyEditor(){
  const id=project?.id
  return createEmptyEditor({
    recent:id?()=>recentNotes(noteNavigation.recent(id),file=>{
      if(project?.id!==id)throw new Error('项目已切换')
      if(window.notes.externalNoteProbe)return api('externalNoteProbe',id,file)
    }):null,
    openNote:file=>{if(project?.id===id)openTreeNote(file,'editor')},
    jot:jots.enabled?jots.open:null,
    tour:()=>openGuide(true),
    project,projects,newNote:()=>createFromMenu('note'),firstNote:()=>void beginFirstNote(),
    openFolder:()=>$('open').click(),intake:window.notes.intakePick?()=>void beginOnboardingIntake():null
  })
}
function paneTitle(label,symbol){
  const n=node('div','paneTitle');n.append(icon(symbol),node('span','',label));return n
}
async function paintEditor(bookmark=null,{forceVisual=false}={}){
  const epoch=++editorEpoch
  navigation.unmount()
  await destroyEditor()
  if(epoch!==editorEpoch)return
  const root=$('editor');root.replaceChildren();root.className='editor'
  $('read-only-badge').hidden=true
  lightEditor=Boolean(draft&&shouldUseLightEditor(draft.text))
  noteTools.close();$('doc-actions').hidden=!draft;buttons()
  if(!draft){writingView.setFocus(false);root.append(emptyEditor());navigation.mount();return}
  const d=draft,p=project,file=rel
  const heavy=lightEditor||shouldDeferPreview(d.text)
  const cites=!heavy&&/\[@/.test(d.text)&&hasCitationTokens(md.parse(d.text,{}))
  const {header:visualHeader,body:visualBody}=separateVisualTags(d.text)
  const embedded=!heavy&&d.text.includes('inspiration:include')&&hasTransclusions(d.text)
  if(embedded&&forceVisual)notice('含动态正文引用的笔记用双栏编辑。')

  if(cites&&forceVisual)notice('含学术引用的笔记用双栏编辑，右侧显示参考文献。')
  if(mode==='split'||lightEditor||cites||embedded||heavy&&!forceVisual){
    root.classList.add('split');root.classList.toggle('large-editor',lightEditor)
    const left=node('section','pane source'),right=node('section','pane'),source=node('div','note-editor'),paper=node('article','paper')
    paper.id='preview'
    left.id='source-pane';right.id='preview-pane'
    const handle=node('div','split-handle');handle.tabIndex=0
    handle.setAttribute('role','separator');handle.setAttribute('aria-label','调整双栏比例')
    handle.setAttribute('aria-controls',left.id);handle.setAttribute('aria-orientation','vertical')
    handle.title='拖动调整双栏比例，双击恢复对半'
    const light=lightEditor,sourceLabel=paneTitle('Markdown 原文','code')
    if(light)sourceLabel.append(node('span','light-editor-tag','大文档模式'))
    const sourceMode=node('button','source-mode-toggle')
    sourceMode.type='button'
    sourceMode.setAttribute('aria-label','源码模式')
    sourceMode.setAttribute('aria-controls',right.id)
    sourceMode.setAttribute('aria-pressed','false')
    sourceMode.title='展开为单栏源码'
    const sourceModeText=node('span','','源码模式')
    sourceMode.append(icon('code'),sourceModeText)
    sourceLabel.append(sourceMode)
    left.append(sourceLabel,source)
    right.append(paneTitle(heavy?'按需预览':'实时预览','preview'),paper);root.append(left,handle,right)
    writingView.connectSplit(root,handle)
    let previewStatus
    const base=heavy?[lineNumbers(),drawSelection(),history(),keymap.of([...defaultKeymap,...historyKeymap])]:[basicSetup,markdown(),EditorView.lineWrapping]
    const editor=new EditorView({parent:source,doc:d.text,extensions:[
      ...base,sourceCodeLineHighlights,findDecorations,EditorView.contentAttributes.of({'aria-label':'Markdown 原文'}),
      EditorView.updateListener.of(update=>{
        if(mounted!==record)return
        if(!update.docChanged){if(update.selectionSet)refreshWordStats();return}
        record.chapterSync?.invalidate()
        d.edit(update.state.doc.toString())
        if(!record.manual&&!record.sourceOnly)renderQueue.schedule({record,paper,text:d.text})
        else if(previewStatus?.dataset.preview==='ready'){
          previewStatus.textContent='原文已更新，点击按钮重新预览。';previewStatus.dataset.preview='stale'
        }
        navigation.documentChanged();status()
      })
    ]})
    const record={kind:'split',editor,draft:d,light,manualPreview,manual:false,sourceOnly:false,previewMark:heavy?null:bookmark}
    if(!heavy)record.chapterSync=mountChapterSync({editor,paper,toggleHost:right.firstElementChild})
    mounted=record
    sourceMode.onclick=()=>{
      if(mounted!==record||transitionsBlocked()||loading||failedOpen)return
      const only=!record.sourceOnly,position=editor.scrollSnapshot()
      record.sourceOnly=only
      root.classList.toggle('source-only',only)
      right.hidden=handle.hidden=only
      sourceMode.setAttribute('aria-pressed',String(only))
      sourceMode.title=only?'返回双栏预览':'展开为单栏源码'
      sourceModeText.textContent=only?'返回双栏':'源码模式'
      if(only){
        renderQueue.cancel()
        record.chapterSync?.destroy();record.chapterSync=null
      }else if(!record.manual){
        record.chapterSync=mountChapterSync({editor,paper,toggleHost:right.firstElementChild})
        right.setAttribute('aria-busy','true')
        renderQueue.schedule({record,paper,text:d.text},28)
      }
      // Same view and document: selection, undo, draft, and the split ratio survive.
      editor.dispatch({effects:position})
      editor.focus()
      paintSaveState()
    }
    inNoteBookmarks.refresh?.()
    function manualPreview(){
      if(record.manual)return
      record.manual=true
      record.chapterSync?.destroy();record.chapterSync=null
      record.previewMark=null
      renderQueue.cancel()
      right.removeAttribute('aria-busy')
      right.firstElementChild.replaceWith(paneTitle('按需预览','preview'))
      paper.replaceChildren()
      const tools=node('div','large-preview-tools'),b=node('button','btn','预览光标附近')
      b.type='button'
      previewStatus=node('p','large-preview-status','先编辑原文，需要时再预览当前段落附近，不影响整篇保存。')
      previewStatus.setAttribute('role','status')
      b.onclick=()=>{
        if(mounted!==record)return
        const {doc,selection}=editor.state,line=doc.lineAt(selection.main.head)
        const scope=previewExcerpt(doc,line.number,selection.main.head-line.from)
        previewInto(paper,scope.text,36)
        previewStatus.textContent=(scope.clipped?'局部预览 · ':'全文预览 · ')+'第 '+scope.from+'–'+scope.to+' 行'+(scope.clipped&&/\[@/.test(scope.text)?' · 引用按当前片段编号':'')
        previewStatus.dataset.preview='ready'
        right.scrollTop=0
      }
      tools.append(b,previewStatus);right.insertBefore(tools,paper)
      navigation.mount(bookmark?.view==='preview'?null:bookmark)
      buttons()
    }
    if(heavy)manualPreview()
    else{
      right.setAttribute('aria-busy','true')
      paper.append(node('p','preview-pending','正在准备预览…'))
      navigation.mount(bookmark?.view==='preview'?null:bookmark)
      // An initial preview doesn't need the debounce used for subsequent edits.
      renderQueue.schedule({record,paper,text:d.text},0)
      buttons()
    }
    return
  }
  const pane=node('section','pane'),paper=node('article','paper');root.append(pane);pane.append(paper)
  const nonce=()=>crypto.randomUUID()
  const equivalent=(a,b)=>md.render(a).trim()===md.render(b).trim()
  const unsupportedBody=unsupported(visualBody)
  const firstPlan=unsupportedBody?visualProtectedPlan(visualBody,nonce()):null
  if(unsupportedBody&&!firstPlan){visualFallback(pane);navigation.mount(bookmark);return}
  const renderEnv={}
  if(firstPlan)md.parse(visualBody,renderEnv)
  async function mountVisual(plan,mayRetry){
    const F=Crepe.Feature
    const codeBundle=codeExtensions(codePrefs.get())
    const config={root:paper,defaultValue:plan?.text??visualBody,preserveSource:true,
      features:{[F.AI]:false,[F.Latex]:true,[F.Toolbar]:false},
      featureConfigs:{
        [F.BlockEdit]:{
          ...insertionLanguage.blockEdit,
          blockHandle:{
            getOffset:({active,blockDom})=>{
              const toggle=active.el.querySelector(':scope > .chapter-fold-toggle')
              blockDom.toggleAttribute('data-beside-fold',Boolean(toggle))
              if(!toggle)return 8
              return active.el.getBoundingClientRect().left-toggle.getBoundingClientRect().left+2
            }
          }
        },
        [F.CodeMirror]:{theme:codePaperTheme,copyText:'复制',searchPlaceholder:'搜索语言',noResultText:'未找到语言',extensions:[codeBundle],renderPreview:(language,content)=>language==='plot'?plotPlaceholder(content):language==='mermaid'?flowchartPlaceholder(content):null},
        [F.Latex]:{katexOptions:mathOptions},[F.Placeholder]:{text:'写下一点灵感…'},[F.ImageInline]:{proxyDomURL:url=>assetFor(p,file,url,d)},[F.ImageBlock]:{
        proxyDomURL:url=>assetFor(p,file,url,d),
        onUpload:async file=>{
          if(draft!==d||imagePending||saving)throw new Error('请稍后再插入图片。')
          imagePending=d;status()
          try {
            const [a]=await prepareImages([file],d.images)
            if(draft!==d)throw new Error('编辑区域已切换。')
            d.images.set(a.src,a);return a.src
          } catch(err){reportError(err);throw err}
          finally{imagePending=null;status()}
        }
      }}}
    const editor=new Crepe(config)
    installVisualImageSizing(editor,{getStagedImage:src=>d.images.get(src)})
    installCalloutEditor(editor)
    installVisualAnnotations(editor)
    installStableHeadingEditor(editor)
    installChapterFolds(editor)
    editor.editor.use(tableCaret)
    editor.editor.use(visualHeadingNumbers(()=>numberHeadings.checked))
    installVisualCodeLineHighlights(editor)
    await installInlineEditor(editor)
    await installVisualBlockMotion(editor)
    installInlineInk(editor)
    if(plan)installVisualProtectedEditor(editor,plan,(box,raw)=>{
      renderSafeMarkdown(box,raw,60,'htmlAndMathml',false,bibliographies.get(p.id),renderEnv)
      for(const img of box.querySelectorAll('img[data-note-image]'))
        void assetFor(p,file,img.dataset.noteImage,d).then(url=>{if(url&&img.isConnected)img.src=url})
    },()=>notice('选区包含受保护的原文，请分段操作或切换到双栏编辑。'))
    editor.editor.use(codeBlockDefaultPlugin(()=>codePrefs.get().defaultLanguage))
    let live=false
    const record={kind:'visual',editor,draft:d,syncedDoc:null,codeBundle,visualHeader,protectedPlan:plan}
    editor.on(listener=>listener.stateUpdated((_ctx,state,prev)=>{
      if(!live||mounted!==record)return
      if(state.doc!==prev.doc)noteVisualChange(record)
      else if(!composing&&!visualSync.has(record)&&!state.selection.eq(prev.selection))refreshWordStats()
    }))
    try{
      await editor.create()
      if(epoch!==editorEpoch){await editor.destroy();return}
      const normalized=editor.editor.action(ctx=>ctx.get(serializerCtx)(ctx.get(editorViewCtx).state.doc))
      if(!equivalent(inflateProtectedVisual(normalized,plan),visualBody)){
        const next=mayRetry?editor.editor.action(ctx=>{
          const parse=ctx.get(parserCtx),serialize=ctx.get(serializerCtx)
          return visualProtectedPlan(visualBody,nonce(),chunk=>{
            const doc=parse(chunk)
            return Boolean(doc&&equivalent(serialize(doc),chunk))
          })
        }):null
        await editor.destroy()
        if(epoch!==editorEpoch)return
        if(next){paper.replaceChildren();md.parse(visualBody,renderEnv);await mountVisual(next,false);return}
        visualFallback(pane);navigation.mount(bookmark);return
      }
      record.syncedDoc=editor.editor.action(ctx=>ctx.get(editorViewCtx).state.doc)
      mounted=record;live=true;navigation.mount(bookmark)
      inNoteBookmarks.refresh?.()
      imageViewer.bindVisual(paper,{isCurrent:()=>mounted===record})
    }catch{
      await editor.destroy().catch(()=>{})
      if(epoch!==editorEpoch)return
      if(!plan&&mayRetry){
        const next=visualProtectedPlan(visualBody,nonce())
        if(next){paper.replaceChildren();md.parse(visualBody,renderEnv);await mountVisual(next,false);return}
      }
      visualFallback(pane);navigation.mount(bookmark)
    }
  }
  await mountVisual(firstPlan,true)
}
async function save(){
  const result=await editorSaves.current()
  if(!result)return
  const [failure]=result.failed
  if(failure){
    notice(failure.message,'error')
    if(failure.code==='CONFLICT'&&failure.tab.draft===draft)showDialog('conflict')
  }else if(result.saved[0]?.draft===draft&&!hasEdits(draft))confirmSave()
}
async function saveAll(){
  const p=project,result=await editorSaves.all()
  if(!result)return
  const {saved,failed}=result
  if(!failed.length){
    const pending=hasEdits(draft)
    notice('已保存 '+saved.length+' 篇笔记。'+(pending?'新修改仍待保存。':''),pending?'info':'success')
    return
  }
  $('save-summary-count').textContent='已保存 '+saved.length+' 篇，另有 '+failed.length+' 篇未保存。'
  $('save-summary-list').replaceChildren(...failed.map(f=>{
    const row=node('article','recovery-row'),copy=node('div','recovery-copy')
    copy.append(node('strong','',f.tab.rel),node('small','',f.message));row.append(copy)
    if(f.code==='CONFLICT'){
      const b=node('button','btn','查看冲突');b.type='button'
      b.setAttribute('aria-label','查看冲突 '+f.tab.rel)
      b.onclick=async()=>{
        $('save-summary').close()
        if(project?.id!==p.id)return
        if(rel!==f.tab.rel)await loadNote(f.tab.rel)
        if(project?.id===p.id&&rel===f.tab.rel&&draft===f.tab.draft)showDialog('conflict')
      }
      row.append(b)
    }
    return row
  }))
  $('save-summary').showModal()
}
$('save-summary-close').onclick=()=>$('save-summary').close()
$('save-all').onclick=()=>void saveAll()
const within=(candidate,base)=>candidate===base||candidate.startsWith(base+'/')
function dismissManagementMenu(restore=false){
  $('tree-menu').hidden=true
  if(restore&&menuAnchor?.isConnected)menuAnchor.focus()
  menuAnchor=null
}
function bindRowMenu(anchor,item,options){
  anchor.dataset.peekType=item.type
  if(item.type==='file'&&!options?.tab){
    anchor.draggable=true
    anchor.ondragstart=event=>{
      if(!event.dataTransfer||!project||transitionsBlocked()){event.preventDefault();return}
      noteDrag={project:project.id,source:item.rel}
      event.dataTransfer.setData(noteDragFormat,JSON.stringify(noteDrag));event.dataTransfer.effectAllowed='copy'
      anchor.classList.add('tree-file-dragging')
    }
    anchor.ondragend=()=>{noteDrag=null;anchor.classList.remove('tree-file-dragging')}
  }
  anchor.oncontextmenu=e=>{e.preventDefault();openManagementMenu(item,anchor,e.clientX,e.clientY,options)}
  anchor.onkeydown=e=>{
    if(e.key==='F2'&&!options?.tab){e.preventDefault();beginManagement('rename',item)}
    else if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){
      const rect=anchor.getBoundingClientRect()
      e.preventDefault();openManagementMenu(item,anchor,rect.left+18,rect.bottom,options)
    }
  }
}
async function copyDirectory(p,file){
  clearNotice()
  try{
    const out=await api('directoryMarkdown',p.id,file)
    if(project?.id!==p.id)return
    await api('copyText',out.text)
    notice(out.truncated?'已复制目录树（过大，已截断）。':'已复制目录树。',out.truncated?'info':'success')
  }catch(e){reportError(e)}
}
function openManagementMenu(item,anchor,x,y,{tab=false,root=false}={}){
  if(!project||transitionsBlocked()||loading||failedOpen)return
  const menu=$('tree-menu');menuAnchor=anchor;menu.replaceChildren()
  const p=project,head=node('div','item-menu-head'),subject=node('span','item-menu-subject')
  const name=item.name||p.name,folder=parentOf(item.rel)
  subject.append(node('strong','',name),node('small','',folder||p.name))
  head.append(icon(item.type==='file'?'file':'folder','item-menu-badge'),subject)
  menu.append(head)
  let group
  function section(label){
    group=node('div','item-menu-group');group.append(node('div','item-menu-label',label));menu.append(group)
  }
  function action(label,glyph,fn,key){
    const b=node('button');b.type='button'
    b.append(icon(glyph),node('span','',label))
    if(key){
      const hint=node('kbd','',key);hint.setAttribute('aria-hidden','true');b.setAttribute('aria-keyshortcuts',key);b.append(hint)
    }
    b.onclick=()=>{dismissManagementMenu(true);fn()};group.append(b)
    return b
  }
  function scopedAction(label,glyph,fn,scope){
    const button=action(label,glyph,fn)
    const hint=node('small','item-scope',scope)
    hint.setAttribute('aria-hidden','true')
    button.setAttribute('aria-description',scope)
    button.append(hint)
  }
  if(!tab&&!root){
    section('整理')
    action('重命名','pen',()=>beginManagement('rename',item),'F2')
    action('移动到…','folder',()=>beginManagement('move',item))
  }
  if(root){section('项目');action('项目外观…','palette',()=>identity.open(p))
    if(window.notes.projectRelinkPreview)action('重新定位项目…','folder-open',()=>void showProjectRelink(p))
  }
  if(item.type==='dir'){
    section('笔记')
    action('从模板新建','template',()=>templatePicker.open(p,item.rel))
    if(typeof window.notes.collectionsList==='function')action('集合视图…','preview',()=>collections.open(item.rel))
    if(typeof window.notes.directoryMarkdown==='function')action('复制目录树','stack',()=>void copyDirectory(p,item.rel))
  }
  if(item.type==='file'){
    section('笔记')
    scopedAction(identity.hasPin(p,item.rel)?'取消置顶':'置顶笔记','bookmark',()=>identity.togglePin(p,item.rel),'随项目')
    const saved=noteNavigation.containsFavorite(p.id,item.rel)
    scopedAction(saved?'取消收藏':'收藏笔记','star',()=>{noteNavigation.toggleFavorite(p.id,item.rel);paintFavorites()},'仅本机')
    action('在目录中定位','focus',()=>void locateInTree(p,item.rel))
    if(rel)action('复制笔记链接','link',()=>void copyNoteLink(p,item.rel))
    if(tab||rel){action('并排参考','split',()=>void sideReference.open(p,item.rel,{returnFocus:anchor}))}
    if(window.notes.snapshotList)action('笔记版本…','stack',()=>void noteSnapshots.open({id:p.id,rel:item.rel}))
    if(window.notes.noteSharePreview)action('打包分享此笔记…','export',()=>void shareSingleNote(p,item.rel))

  }
  section('系统')
  action('在文件管理器中显示','external',()=>void revealItem(p,item.rel,item.type))
  menu.hidden=false
  menu.style.left=Math.max(6,Math.min(x,innerWidth-menu.offsetWidth-6))+'px'
  menu.style.top=Math.max(6,Math.min(y,innerHeight-menu.offsetHeight-6))+'px'
  menu.querySelector('button')?.focus({preventScroll:true})
}
function beginManagement(kind,item){
  dismissManagementMenu()
  if(transitionsBlocked()||loading||failedOpen)return
  if(!sync())return
  if(recovery.affected(project.id,item.rel)){notice('这个位置还有待恢复的草稿，请先处理备份。');return}
  if(tabs.affected(project.id,item.rel).some(t=>t.draft.dirty)){notice('这个位置还有未保存的笔记，请先保存再移动或重命名。');return}
  clearNotice()
  management={...item,projectId:project.id}
  moveParent=''
  showDialog(kind)
}
async function browseMove(folder){
  if(!management)return
  const item=management,epoch=++moveEpoch
  moveReady=false;moveParent=folder;$('confirm').disabled=true
  $('move-up').disabled=folder===''
  $('move-path').textContent=[project.name,folder].filter(Boolean).join(' / ')
  $('move-folders').replaceChildren(node('div','empty','正在读取文件夹…'))
  $('error').textContent=''
  try{
    const entries=await api('list',item.projectId,folder)
    if(epoch!==moveEpoch||!$('modal').open)return
    const nodes=entries.filter(e=>e.type==='dir'&&(item.type!=='dir'||!within(e.rel,item.rel))).map(e=>{
      const b=node('button','move-row');b.type='button';b.append(icon('folder'),node('span','',e.name),icon('right'))
      b.onclick=()=>void browseMove(e.rel);return b
    })
    $('move-folders').replaceChildren(...(nodes.length?nodes:[node('div','empty','没有子文件夹。')]))
    moveReady=folder!==parentOf(item.rel)
    if(!moveReady)$('error').textContent='这是当前位置，请选择其他文件夹。'
    $('confirm').disabled=!moveReady
  }catch(e){
    if(epoch===moveEpoch&&$('modal').open){$('move-folders').replaceChildren();$('error').textContent=errorText(e)}
  }
}
async function manageItem(kind,name){
  const item=management
  if(!item||item.projectId!==project?.id)return
  requireSync();navigation.remember()
  if(recovery.affected(project.id,item.rel))throw new Error('这个位置还有待恢复的草稿，请先处理备份。')
  if(tabs.affected(project.id,item.rel).some(t=>t.draft.dirty))throw new Error('这个位置还有未保存的笔记，请先保存再整理。')
  const old=item.rel,parent=kind==='move'?moveParent:parentOf(old),newName=kind==='move'?item.name:name
  let next,result
  if(window.notes.moveLinksPreview){
    if(!moveLinkPlan){
      const plan=await api('moveLinksPreview',{id:project.id,rel:old,kind:item.type,parent,name:newName})
      if(plan.next===old)return true
      if(plan.changes.length||plan.skipped.length){
        moveLinkPlan=plan;paintMoveLinkPlan(plan);return false
      }
      moveLinkPlan=plan
    }
    const plan=moveLinkPlan
    moveLinkPlan=null
    try{
      result=await api('moveLinksCommit',{id:project.id,token:plan.token,repair:$('move-links-repair')?.checked??true,dirty:tabs.dirty(project.id).map(row=>row.rel)})
      next=result.next
    }catch(error){clearMoveLinkPlan();throw error}
  }else next=await api('relocate',project.id,old,item.type,parent,newName)

  if(old===next&&!result?.partial)return true
  reading.remap(project.id,old,next);tabs.remap(project.id,old,next);noteNavigation.remap(project.id,old,next)
  noteTags.refresh({rescan:true})
  const warnings=[]
  if(result?.message)warnings.push(result.message)
  try{await inNoteBookmarks.remap(project.id,old,next)}catch(error){warnings.push('旧书签未更新：'+errorText(error))}
  try{await identity.remap(project,old,next)}catch(error){warnings.push('置顶路径未更新：'+errorText(error))}
  const lift=key=>within(key,old)?next+key.slice(old.length):key
  expanded=new Set([...expanded].map(lift))
  const movedActive=rel&&within(rel,old)
  if(movedActive)rel=lift(rel)
  const affected=new Set(result?.changed?.map(row=>row.next)??[])
  const affectsNote=movedActive||affected.has(rel)
  sideReference.remap?.(project,old,next);sideReference.reloadIf?.(project,affected)
  for(const file of affected){
    const tab=tabs.find(project.id,file)
    if(!tab||tab.draft.dirty||file===rel)continue
    try{const fresh=new Draft(await api('read',project.id,file));fresh.setMode(tab.draft.mode);tab.draft=fresh}
    catch(e){warnings.push(errorText(e))}
  }
  selected=item.type==='dir'?next:parentOf(next)
  for(let part=selected;part;part=parentOf(part))expanded.add(part)
  if(affectsNote){
    const tab=tabs.find(project.id,rel)
    try {draft=new Draft(await api('read',project.id,rel));draft.setMode(mode);if(tab)tab.draft=draft}
    catch(e){notice('已调整位置，但暂时无法重新读取笔记：'+errorText(e))}
    await paintEditor(tab?.mark??reading.get(project.id))
  }
  await drawTree()
  const summary=kind==='move'?'已移动到 '+displayPath(project,parentOf(next)):'已重命名为 '+next.split('/').at(-1)
  notice([summary,...warnings].join('；'),warnings.length?'info':'success');return true
}
$('move-up').onclick=()=>void browseMove(parentOf(moveParent))
$('tree-menu').addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dismissManagementMenu(true);return}
  if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
  e.preventDefault()
  const rows=[...$('tree-menu').querySelectorAll('button')],i=rows.indexOf(document.activeElement)
  const next=e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length
  rows[next]?.focus()
})
$('tree-menu').addEventListener('focusout',e=>{
  if(!$('tree-menu').hidden&&e.relatedTarget&&!$('tree-menu').contains(e.relatedTarget))dismissManagementMenu()
})
document.addEventListener('pointerdown',e=>{if(!$('tree-menu').hidden&&!$('tree-menu').contains(e.target))dismissManagementMenu()})
window.addEventListener('resize',()=>dismissManagementMenu())

const releaseDialog=$('release-dialog')
function releaseAction(label,fn,{primary=false}={}){
  const b=node('button',primary?'solid':'btn',label);b.type='button';b.onclick=fn;return b
}
function showReleaseDialog(title,description,content,actions){
  $('release-title').textContent=title;$('release-description').textContent=description
  $('release-description').hidden=!description
  $('release-error').textContent=''
  $('release-content').replaceChildren(...content)
  $('release-actions').replaceChildren(...actions)
  releaseDialog.showModal()
}
function closeRelease(){if(!releaseDialog.hasAttribute('aria-busy'))releaseDialog.close()}
releaseDialog.addEventListener('cancel',e=>{if(releaseDialog.hasAttribute('aria-busy'))e.preventDefault()})
async function runRelease(task){
  if(releaseDialog.hasAttribute('aria-busy'))return
  releaseDialog.setAttribute('aria-busy','true')
  const controls=[...releaseDialog.querySelectorAll('button')]
  for(const c of controls)c.disabled=true
  $('release-error').textContent=''
  try{await task()}catch(e){$('release-error').textContent=errorText(e)}
  finally{releaseDialog.removeAttribute('aria-busy');for(const c of controls)c.disabled=false}
}
async function beginFirstNote(){
  if(project||!commandState().canCreate)return
  let picked
  await run(async()=>{
    picked=await api('open','first-note')
    if(!picked)return
    projects=await api('projects')
    await openProject(picked,{skipLast:true})
  })
  if(picked&&project?.id===picked.id)createFromMenu('note')
}
async function beginOnboardingIntake(){
  if(transitionsBlocked())return
  let picked
  await run(async()=>{
    picked=await api('open','intake')
    if(!picked)return
    projects=await api('projects');await openProject(picked,{skipLast:true})
    selected=''
  })
  if(picked&&project?.id===picked.id&&!transitionsBlocked())void noteIntake.open(null,{onboarding:true})
}
async function showProjectRelink(p){
  if(transitionsBlocked()||!window.notes.projectRelinkPreview)return
  let plan
  await run(async()=>{plan=await api('projectRelinkPreview',p.id)})
  if(!plan||transitionsBlocked())return
  const paths=node('dl','release-paths')
  for(const [title,value] of [['原位置',plan.previousRoot],['新位置',plan.root]])paths.append(node('dt','',title),node('dd','',value))
  const sample=node('ul','release-paths-sample')
  for(const file of plan.sample??[])sample.append(node('li','',file))
  const detail=plan.sameDirectory?'已识别出原来的目录。项目编号和设置不变。':'无法确认它是原目录，请核对位置和笔记后再接回项目。'
  const done=releaseAction('使用这个文件夹',()=>void runRelease(async()=>{
    const row=await api('projectRelinkCommit',p.id,plan.token)
    projects=projects.map(item=>item.id===row.id?row:item)
    if(project?.id===row.id){project=row;await identity.load?.(row);await drawTree()}
    releaseDialog.close();notice('已接回项目，笔记和设置保留在项目目录。','success')
  }),{primary:true})
  showReleaseDialog('重新定位项目',detail,sample.childElementCount?[paths,node('strong','','目录中的笔记'),sample]:[paths],
    [releaseAction('取消',closeRelease),done])
}
async function shareSingleNote(p,file){
  if(transitionsBlocked())return
  if(!sync())return
  const tab=tabs.find(p.id,file)
  if(tab?.draft.dirty||recovery.find(p.id,file)){notice('先保存这篇笔记或处理草稿，再打包分享。');return}
  let plan
  await run(async()=>{
    const {version}=await api('read',p.id,file)
    plan=await api('noteSharePreview',p.id,file,version)
  })
  if(!plan||transitionsBlocked())return
  const counts=node('ul','release-paths-sample')
  counts.append(node('li','','Markdown：1 篇'),node('li','','本地图片：'+plan.imageCount+' 张'))
  if(plan.omittedLinks)counts.append(node('li','release-warning','有 '+plan.omittedLinks+' 处其他笔记链接；不会把其他笔记打包。'))
  if(plan.omittedImages)counts.append(node('li','release-warning','有 '+plan.omittedImages+' 处图片无法安全打包。'))
  showReleaseDialog('打包分享此笔记',plan.filename,[counts],[
    releaseAction('取消',closeRelease),releaseAction('保存 ZIP…',()=>void runRelease(async()=>{
      const result=await api('noteShareCommit',plan.token)
      releaseDialog.close();if(result)notice('已导出单篇笔记 ZIP。','success')
    }),{primary:true})
  ])
}

let moveLinkPlan=null
function clearMoveLinkPlan(){
  if(!$('move-link-review'))return
  moveLinkPlan=null;$('move-link-review').hidden=true;$('move-link-review').replaceChildren()
  if(dialogKind==='move'||dialogKind==='rename'){
    $('confirm').textContent=dialogKind==='move'?'移动到这里':'重命名'
    $('field').disabled=false;$('move-picker').hidden=dialogKind!=='move'
  }
}
function paintMoveLinkPlan(plan){
  const review=$('move-link-review')
  const list=node('ul','release-paths-sample')
  for(const row of plan.changes.slice(0,40))list.append(node('li','',row.rel+(row.count?' · '+row.count+' 处':'')))
  if(plan.changes.length>40)list.append(node('li','','另有 '+(plan.changes.length-40)+' 篇'))
  for(const row of plan.skipped.slice(0,12))list.append(node('li','release-warning',row.rel+'：'+row.reason))
  if(plan.skipped.length>12)list.append(node('li','release-warning','另有 '+(plan.skipped.length-12)+' 篇未自动处理'))
  const label=node('label','release-check')
  const check=node('input');check.type='checkbox';check.id='move-links-repair';check.checked=true;check.disabled=!plan.changes.length
  label.append(check,node('span','','同时更新 '+plan.changes.length+' 篇笔记中可确认的相对路径'))
  review.replaceChildren(node('strong','','新位置：'+plan.next),label,list)
  review.hidden=false;$('field').disabled=true;$('move-picker').hidden=true
  $('confirm').textContent='确认整理'
}
function paintConflictDiff(disk,mine){
  if(disk.length+mine.length>180000){$('compare-disk').textContent=disk||'（空文件）';$('compare-mine').textContent=mine||'（空文件）';return}
  const flags=compareMarkdownLines(disk,mine)
  for(const [key,value] of [['disk',disk],['mine',mine]]){
    const output=$('compare-'+key),lines=value.split('\n')
    if(lines.length>2600){output.textContent=value;continue}
    const rows=lines.map((line,i)=>{
      const span=node('span',flags[key][i]?'release-diff-changed':'',line)
      span.dataset.line=String(i+1);return span
    })
    output.replaceChildren(...rows)
  }
}
function showDialog(kind){
  dialogKind=kind;clearMoveLinkPlan();$('field').value='';$('error').textContent='';$('choices').replaceChildren()
  const conflict=kind==='conflict',move=kind==='move',rename=kind==='rename'
  $('move-picker').hidden=!move
  $('compare').hidden=!conflict;$('modal').classList.toggle('compare-dialog',conflict)
  $('confirm').hidden=conflict
  $('confirm').textContent=move?'移动到这里':rename?'重命名':'确定'
  $('confirm').disabled=move
  $('field').hidden=conflict||move;$('fieldLabel').hidden=conflict||move
  $('modalTitle').textContent={folder:'新建文件夹',note:'新建 Markdown 笔记',conflict:'原文件已变更',rename:'重命名',move:'移动到…'}[kind]
  $('modalInfo').textContent=conflict?'原文件没有被覆盖。可以继续编辑，或把当前草稿另存为副本。':move?'选择新位置，确认前会检查可能受影响的相对图片或链接。':rename?'输入新名称，确认前会检查可能受影响的链接。':'新建位置：'+displayPath(project,selected)
  $('fieldLabel').textContent=rename?'新名称':kind==='folder'?'文件夹名称':'笔记名称'
  if(rename)$('field').value=management.name
  $('field').placeholder=kind==='folder'?'例如 随手记':'例如 今天.md'
  if(conflict){
    const p=project,file=rel,d=draft,ticket=++compareEpoch
    $('compare-disk').textContent='正在读取磁盘版本…';$('compare-mine').textContent=d?.text||''
    const active=()=>ticket===compareEpoch&&$('modal').open&&dialogKind==='conflict'&&project?.id===p?.id&&rel===file
    let shown
    const reload=releaseAction('载入磁盘版本…',()=>{})
    reload.disabled=true
    reload.onclick=()=>{
      if(!active()||!shown)return
      guardDrafts({
        title:'放弃草稿并载入磁盘版本？',files:[file],cancel:'取消',confirm:'确认放弃草稿并载入',danger:true
      },async()=>{
        if(!active()||busy||saving)return
        busy=true;buttons();reload.disabled=true
        discardingDrafts.add(d)
        try{
          const latest=await api('read',p.id,file)
          if(!active()||latest.rel!==file||latest.version!==shown.version||latest.identity!==shown.identity)throw new Error('磁盘版本又变了。请关闭并重新比较。')
          if(hasVault&&!await backups.discard(p.id,file))throw new Error('无法清理草稿备份；编辑内容仍保留。')
          const tab=tabs.find(p.id,file)
          if(!tab||tab.draft!==d)return
          navigation.remember()
          const replacement=new Draft(latest);replacement.setMode(mode)
          externalChanges.delete(d);draft=tab.draft=replacement
          $('modal').close();await paintEditor(tab.mark)
          notice('已载入磁盘版。','success')
        }catch(e){if(active())$('error').textContent=errorText(e)}
        finally{discardingDrafts.delete(d);if(draft===d)observeDraft(p.id,file,d);busy=false;buttons();reload.disabled=false}
      })
    }
    void api('read',p.id,file).then(value=>{
      if(!active())return
      shown=value;reload.disabled=value.rel!==file
      paintConflictDiff(value.text,d?.text??'')
    }).catch(e=>{if(active())$('compare-disk').textContent=['ENOENT','ENOTDIR'].includes(e.code)?'原文件已不存在。':errorText(e)})
    const b=node('button','btn','另存为副本');b.type='button'
    b.onclick=async()=>{
      b.disabled=true
      let dir=parentOf(file)
      if(dir){
        try{await api('list',p.id,dir)}
        catch(e){
          if(!['ENOENT','ENOTDIR'].includes(e.code)){if(active()){$('error').textContent=errorText(e);b.disabled=false}return}
          dir=''
        }
      }
      if(!active())return
      $('modal').close();showDialog('note');copyParent=dir
      dialogKind='copy';$('modalTitle').textContent='另存为副本'
      $('modalInfo').textContent='保存副本到：'+displayPath(p,dir)
      $('field').value=file.split('/').at(-1).replace(/\.md$/i,'')+'-副本.md'
      $('field').select()
    }
    $('choices').append(b,reload)
  }
  $('modal').showModal()
  if(move)void browseMove('')
  else if(!conflict){$('field').focus();if(rename)$('field').select()}
}
$('form').onsubmit=async ev=>{
  ev.preventDefault();if(closingRequested||busy||saving||imagePending||!project)return
  const k=dialogKind
  const isManage=k==='rename'||k==='move'
  if(k!=='folder'&&k!=='note'&&k!=='copy'&&!isManage)return
  const name=$('field').value.trim()
  if(k==='move'&&!moveReady)return
  if(k!=='move'&&!name){$('error').textContent='请输入名称。';return}
  busy=true;buttons();$('confirm').disabled=true
  try{
    if(isManage){
      if(await manageItem(k,name)===false)return
    }else if(k==='folder'){
      expanded.add(selected);selected=await api('mkdir',project.id,selected,name);expanded.add(selected);await drawTree()
    }else if(k==='copy'){
      requireSync();const oldDraft=draft,snapshot=oldDraft.text
      const file=await api('create',project.id,copyParent,name)
      const blank=await api('read',project.id,file)
      await api('save',project.id,file,blank.version,snapshot,pendingAssets(oldDraft,snapshot),blank.identity)
      await loadNote(file)
    }else{
      const file=await api('create',project.id,selected,name)
      await loadNote(file)
    }
    $('modal').close()
    if(k==='note'&&mounted)focusEditor(mounted)
  }catch(e){$('error').textContent=errorText(e)}
  finally{busy=false;$('confirm').disabled=k==='move'&&!moveReady;buttons()}
}
$('cancel').onclick=()=>{if(!busy)$('modal').close()}
$('modal').addEventListener('cancel',e=>{if(busy)e.preventDefault()})
$('modal').addEventListener('close',()=>{moveEpoch++;management=null;clearMoveLinkPlan()})
$('field').addEventListener('input',()=>{if(moveLinkPlan)clearMoveLinkPlan()})

$('open').onclick=async()=>{
  if(transitionsBlocked())return
  hideProjectMenu(true)
  let picked
  await run(async()=>{picked=await api('open');if(picked)projects=await api('projects')})
  if(picked)requestProject(picked)
}
const collections=mountNoteCollections({
  api,getProjectId:()=>project?.id,
  openNote:file=>openTreeNote(file,'editor'),
  canWrite:file=>{
    if(!sync())return false
    return Boolean(project&&!tabs.find(project.id,file)?.draft.dirty&&!closingRequested&&!saving&&!composing)
  },
  onChanged:async file=>{
    sideReference.reloadIf(project,[file])
    if(!sync())return
    if(rel===file&&draft&&!draft.dirty){
      navigation.remember()
      await loadNote(file,{departureCaptured:true})
    }
    if(noteTags.refresh)noteTags.refresh({rescan:true})
  }
})
const projectTransfer=initProjectTransfer({
  menu:$('project-menu'),trigger:$('project'),
  api:async(name,...args)=>{
    if(name==='transferExport')await preparePortableExport(args[0],projects,{
      appearance:p=>identity.ensurePortable?.(p),
      bookmarks:id=>inNoteBookmarks.ensurePortable?.(id)
    })
    return api(name,...args)
  },projects:()=>projects,active:()=>project?.id,
  dirty:id=>!sync()||Boolean(tabs.dirty(id).length),blocked:transitionsBlocked,closeMenu:()=>hideProjectMenu(true),
  imported:async()=>{projects=await api('projects');if(project)await drawTree()},
  openImported:row=>requestProject(projects.find(p=>p.id===row.id))
})
$('project-new-note').onclick=()=>createFromMenu('note')
const rescueDialog=$('editing-rescue'),rescueText=$('editing-rescue-text')
$('status').onclick=()=>{
  if(!visualSync.failed(mounted)){void save();return}
  if(!commandState().canFlush)return
  try{rescueText.value=visualSync.recoveryText()}
  catch{rescueText.value=$('editor').querySelector('.ProseMirror')?.innerText??''}
  rescueDialog.showModal()
  rescueText.focus();rescueText.select()
}
$('editing-rescue-return').onclick=()=>rescueDialog.close()
$('editing-rescue-undo').onclick=()=>{
  rescueDialog.close()
  if(!mounted||!visualSync.failed(mounted))return
  if(runEdit(mounted,'undo'))afterCommand(mounted)
  else notice('没有可撤销的修改，请复制文字后继续编辑。')
}
rescueDialog.addEventListener('close',()=>{
  rescueText.value=''
  if(mounted)focusEditor(mounted)
})
function createFromMenu(kind){
  if(!commandState().canCreate)return
  if(!project&&kind==='note')void beginFirstNote()
  else if(project&&sync())showDialog(kind)
}
$('save').onclick=()=>void save()
const exportDialog=$('export-dialog')
let sampleTokens=[]
function selectedAppearance(){
  return $('export-styled').checked?exportAppearance(themePrefs,$('editor').dataset.projectPaper):null
}
function previewExport(){
  const appearance=selectedAppearance(),sample=$('export-sample')
  const {heading,title,text,quote}=exportSample(sampleTokens,{
    title:sample.dataset.title,chapter:Boolean(chapterExport),includeMetadata:$('export-metadata').checked
  })
  sample.style.cssText=appearance?.vars??''
  if(appearance)sample.dataset.noteStyle=appearance.style
  else delete sample.dataset.noteStyle
  const label=sample.querySelector('strong')
  label.textContent=heading?.label||title
  label.dataset.depth=String(heading?.depth??1)
  if(heading&&$('export-number-headings').checked)label.dataset.noteHeadingNumber='1'
  else delete label.dataset.noteHeadingNumber
  sample.querySelector('span').textContent=text
  sample.toggleAttribute('data-quote',quote)
  $('export-layout-hint').textContent=appearance?
    appearance.label+' · '+appearance.type.size+' px · 内置字体按需嵌入，缺字时用系统字体。':'白底与系统字体，适合打印和轻量分享。'
}
$('export-layout').onchange=previewExport
$('export-metadata').onchange=previewExport
$('export-number-headings').onchange=previewExport
function exportState(text,working){
  if(text!==null)$('export-state').textContent=text
  exportDialog.setAttribute('aria-busy',String(working))
  for(const id of ['export-layout','export-pdf','export-html','export-cancel','export-number-headings','export-page-numbers'])$(id).disabled=working
  $('export-metadata').disabled=working||chapterExport!==null
}
function openNoteExport(line=null){
  if(transitionsBlocked()||closingRequested||!draft)return
  if(!sync())return
  hideFormat();dismissManagementMenu()
  const plan=line===null?null:planChapterExport({text:draft.text,line,md})
  if(line!==null&&!plan){notice('此章节无法安全识别，未打开导出。');return}
  chapterExport=plan?{plan,file:rel,project:project.id,draft,text:draft.text}:null
  clearNotice()
  $('export-title').textContent=plan?'导出此章节':'导出当前笔记'
  const name=rel.split('/').at(-1)
  $('export-note-name').textContent=plan?plan.title:name
  sampleTokens=md.parse((plan?.text??draft.text).slice(0,4096),{})
  $('export-sample').dataset.title=plan?.title||name.replace(/\.md$/i,'')
  $('export-metadata').closest('label').hidden=Boolean(plan)
  $('export-detail').textContent=plan?'脚注、参考文献和本地图片仅带本章用到的内容。':'默认不包含开头的 YAML。其他笔记不会随单篇文件一起导出。'
  $('export-metadata').checked=false
  $('export-page-numbers').checked=false
  $('export-number-headings').checked=themePrefs.numberHeadings
  $('export-standard').checked=true
  previewExport()
  exportState(plan?'仅导出所选标题、子章节和用到的资料，不修改原 Markdown。':
    draft.dirty?'会导出当前未保存的改动，不修改原 Markdown。':'导出全文，包括正文和可以读取的本地图片。',false)
  exportDialog.showModal()
}
$('export-note').onclick=()=>openNoteExport()
exportDialog.addEventListener('close',()=>{if(!exportDialog.open){chapterExport=null;sampleTokens=[]}})
$('export-cancel').onclick=()=>{if(!exporting)exportDialog.close()}
exportDialog.addEventListener('cancel',e=>{if(exporting)e.preventDefault()})
async function exportNote(format){
  if(exporting||!draft||!project||!exportDialog.open)return
  if(!sync())return
  const file=rel,p=project,selected=chapterExport,plan=selected?.plan
  const title=plan?.title??file.split('/').at(-1).replace(/\.md$/i,'')
  const text=draft.text,snapshot={images:new Map(draft.images)}
  if(selected&&(selected.file!==file||selected.project!==p.id||selected.draft!==draft||selected.text!==text)){
    exportState('笔记已变化。请关闭窗口，再从大纲选择章节。',false);return
  }
  const includeMetadata=!plan&&$('export-metadata').checked
  const showPageNumbers=format==='pdf'&&$('export-page-numbers').checked
  const numberHeadings=$('export-number-headings').checked
  const appearance=selectedAppearance()
  exporting=true;buttons();exportState(plan?'正在准备所选章节与本地附件…':'正在准备全文与本地附件…',true)
  try{
    const noteBibliography=/\[@/.test(text)&&hasCitationTokens(md.parse(text,{}))?await refreshCitations(p.id):[]
    const read=target=>readSavedReference(p.id,target)
    const scoped=plan?await prepareChapterExport(plan,{from:file,read}):null
    const expanded=scoped?.text??(text.includes('inspiration:include')?await expandTransclusions({from:file,text,read}):text)
    const {html,missing,fonts}=await buildExportDocument({title,text:typeof expanded==='string'?expanded:expanded.text,includeMetadata,showPageNumbers,appearance,
      chapter:Boolean(plan),chapterSource:file,numberHeadings,
      render:(root,source,budget,output)=>renderSafeMarkdown(root,source,budget,output,false,noteBibliography,scoped?.env),
      asset:ref=>assetFor(p,file,ref,snapshot)})
    exportState(missing?'有 '+missing+' 张图片无法嵌入，导出中会标记。正在等待选择保存位置…':'文件已准备好，正在等待选择保存位置…',true)
    const result=await api('exportDocument',format,[...title].slice(0,120).join(''),html,fonts)
    if(result){exportDialog.close();notice('已导出 '+result.name+(missing?'（'+missing+' 张图片未嵌入）':'。'),missing?'info':'success')}
    else exportState('没有写入文件。可重新选择导出格式。',false)
  }catch(e){exportState(errorText(e),false)}
  finally{exporting=false;exportState(null,false);buttons()}
}
$('export-pdf').onclick=()=>void exportNote('pdf')
$('export-html').onclick=()=>void exportNote('html')
async function setEditorMode(m,focus=false){
  if((m==='split'?mounted?.kind==='split'&&mode==='split':mounted?.kind==='visual')||lightEditor||!draft||loading||failedOpen)return
  await run(async()=>{
    if(!sync())return
    navigation.remember();const mark=tabs.find(project.id,rel)?.mark??null;mode=m;draft.setMode(m);await paintEditor(mark,{forceVisual:m==='visual'})
    if(focus&&mounted)focusEditor(mounted)
  })
}
$('share-note').onclick=()=>{if(project&&rel)void shareSingleNote(project,rel)}
$('split').onclick=()=>void setEditorMode(mounted?.kind==='split'?'visual':'split')
function afterCommand(record){
  if(record.kind==='visual')sync()
  focusEditor(record)
}
const tableConverter=mountTableConverter({
  host:$('edit-table'),blank:()=>tableMarkdown(Number($('edit-rows').value),Number($('edit-cols').value)),
  clipboard:text=>api('copyText',text),notify:notice
})
const tableChart=mountTableChart({
  insertPng:(file,{alt,context})=>stageEditorImages([file],{insert:([image])=>context.insertImage(image.src,alt)}),
  onInserted:()=>{if(mounted)focusEditor(mounted)}
})
const formulaBuilder=mountFormulaBuilder({onInserted:()=>{if(mounted)afterCommand(mounted)}})
const annotation=mountScreenshotAnnotator({
  copyPng:data=>api('copyPlotImage',data),canInsert:()=>Boolean(mounted&&draft&&!busy&&!saving&&!imagePending&&!loading&&!failedOpen),
  insertPng:file=>stageEditorImages([file]),opener:$('project'),onInserted:()=>{if(mounted)focusEditor(mounted)}
})
const appendNote=mountAppendNote({
  api,context:()=>({project:project?.id,file:rel,draft,record:mounted}),sync,
  isDirty:(id,file)=>Boolean(tabs.find(id,file)?.draft.dirty||recovery.find(id,file)),
  onSaved:(id,file,result)=>{
    sideReference.reloadIf({id},[file])
    const target=tabs.find(id,file)?.draft
    if(target&&!target.dirty){target.edit(result.text);target.saved(result.text,result.version,result.identity);externalChanges.delete(target)}
    status()
  },notify:notice
})
const propertiesPanel=mountNoteProperties({
  trigger:$('note-properties-trigger'),getContext:()=>draft&&project&&rel?{project:project.id,file:rel,draft}:null,sync,
  canOpen:()=>typeof window.notes.notePropertiesRead==='function'&&!transitionsBlocked()&&!loading&&!failedOpen,
  request:(method,...args)=>api(method,...args),
  afterSave:async ctx=>{
    sideReference.reloadIf({id:ctx.project},[ctx.file])
    if(project?.id!==ctx.project||rel!==ctx.file||draft!==ctx.draft||draft.dirty)return
    const result=await api('read',ctx.project,ctx.file)
    if(project?.id!==ctx.project||rel!==ctx.file||draft!==ctx.draft||draft.dirty)return
    const tab=tabs.find(ctx.project,ctx.file)
    navigation.remember()
    draft.edit(result.text);draft.saved(result.text,result.version,result.identity);externalChanges.delete(draft)
    await paintEditor(tab?.mark??null);void drawTree()
  },notify:notice
})
const extractNote=mountExtractNote({
  api,current:()=>mounted,context:()=>({project:project?.id,file:rel,folder:selected,draft}),
  sync,onCreated:()=>drawTree(),onChange:()=>sync(),notify:notice
})
function openEditDialog(id,record){
  const link=id==='link'?linkSelection(record):null
  if(id==='link'&&!link){notice('请选择同一段内的链接文字。');return}
  editDialog={id,record,link,source:draft,heading:null,confirmed:false,writing:false}
  clearFixedHeading()
  hideHeadingPicker()
  const table=id==='table'
  $('heading-current').hidden=false;for(const id of ['edit-label','edit-href'])$(id).parentElement.hidden=false
  $('edit-title').textContent=table?'插入表格':link?.href?'编辑链接':'插入链接'
  $('edit-table').hidden=!table;$('edit-link').hidden=table
  for(const key of ['edit-cols','edit-rows'])$(key).disabled=!table
  for(const key of ['edit-label','edit-href'])$(key).disabled=table
  $('edit-error').textContent=''
  $('edit-apply').textContent=table||!link?.href?'插入':'确认'
  $('edit-cols').value='2';$('edit-rows').value='3'
  $('edit-label').value=link?.label||'';$('edit-href').value=link?.href||''
  if(table)tableConverter.reset()
  $('edit-dialog').showModal();$(table?'edit-cols':'edit-href').focus()
}
$('edit-form').onsubmit=async e=>{
  e.preventDefault()
  const d=editDialog
  if(!d||d.record!==mounted||d.writing)return
  try{
    if(d.id==='embed-note'){
      if(!await commitReference(d))return
    }else if(d.id==='table'){
      if(!putTable(d.record,tableConverter.markdown()))throw new Error('无法在当前位置插入表格。')
    }else{
      const href=cleanHref($('edit-href').value)
      if(d.heading&&$('edit-fixed-anchor').checked){
        const done=await commitFixedHeading(d,href)
        if(!done)return
      }else putLink(d.record,d.link,$('edit-label').value.trim()||href,href)
    }
    $('edit-dialog').close()
    afterCommand(d.record)
  }catch(err){$('edit-error').textContent=errorText(err)}
}
function clearFixedHeading(){
  $('edit-fixed-choice').hidden=true
  $('edit-fixed-anchor').checked=false
  if(editDialog){editDialog.heading=null;editDialog.confirmed=false}
}
$('edit-href').addEventListener('input',clearFixedHeading)
$('edit-fixed-anchor').addEventListener('change',()=>{
  if(!editDialog)return
  editDialog.confirmed=false
  $('edit-error').textContent=''
  $('edit-apply').textContent=editDialog.link?.href?'确认':'插入'
})
function setFixedChoice(ctx,row){
  clearFixedHeading()
  if(!row?.canPin)return
  editDialog.heading={row,file:ctx.file,text:ctx.text,version:ctx.version,identity:ctx.identity,project:ctx.project}
  $('edit-fixed-choice').hidden=false
  $('edit-fixed-anchor').disabled=false
  $('edit-fixed-help').textContent=row.anchorConflict?'这个标题已有重复锚点，请先在原文修正。'
    :row.anchor?'可以复用已有固定锚点。'
    :ctx.file===rel?'标题改名或同名标题增减后，仍指向这一节。':'需要在目标笔记中添加锚点，写入前会再次确认。'
}
function setLinkWriting(d,on){
  d.writing=on
  $('edit-dialog').setAttribute('aria-busy',String(on))
  for(const id of ['heading-current','heading-project','edit-label','edit-href','edit-apply','edit-cancel','edit-fixed-anchor'])$(id).disabled=on
}
async function commitFixedHeading(d,ordinary){
  const h=d.heading
  if(h.project!==project?.id||d.source!==draft||d.record!==mounted)throw new Error('编辑区已变更，请重新插入链接。')
  if(h.row.anchorConflict)throw new Error('该标题的固定锚点重复，请先在原文中修正。')
  const local=h.file===rel
  if(!local&&!h.row.anchor&&!d.confirmed){
    if(tabs.find(h.project,h.file)?.draft.dirty||recovery.find(h.project,h.file))
      throw new Error('目标笔记有未保存改动或恢复草稿，请先处理后再添加固定锚点。')
    d.confirmed=true
    $('edit-error').textContent='将在「'+h.file+'」添加固定锚点并保存。请再次确认。'
    $('edit-apply').textContent='确认写入并插入'
    return false
  }
  requireSync()
  const fresh=local?{text:draft.text,version:draft.version,identity:draft.identity}:await (async()=>{
    setLinkWriting(d,true)
    try{return await api('read',h.project,h.file)}
    finally{setLinkWriting(d,false)}
  })()
  if(editDialog!==d||d.record!==mounted||d.source!==draft||fresh.text!==h.text||fresh.version!==h.version||fresh.identity!==h.identity)
    throw new Error('目标笔记已修改，请重新选择标题。')
  let id=h.row.anchor
  if(!id){
    do{id='section-'+crypto.randomUUID().replaceAll('-','').slice(0,16)}while(fresh.text.includes(id))
  }
  const plan=anchorInsertion(fresh.text,h.row,id)
  const href=headingHref(rel,h.file,id),label=$('edit-label').value.trim()||ordinary
  if(!href)throw new Error('无法创建此固定链接。')
  if(!local&&plan.insert){
    const target=tabs.find(h.project,h.file)
    if(target?.draft.dirty||recovery.find(h.project,h.file))
      throw new Error('目标笔记有未保存改动或恢复草稿，请先处理后再添加固定锚点。')
    const next=fresh.text.slice(0,plan.from)+plan.insert+fresh.text.slice(plan.from)
    if(!findHeading(headingChoices(md.parse(next,{})),id))throw new Error('无法安全地在目标标题处插入锚点。')
    setLinkWriting(d,true)
    try{
      const saved=await api('save',h.project,h.file,fresh.version,next,[],fresh.identity)
      sideReference.reloadIf({id:h.project},[h.file])
      if(target){target.draft.edit(next);target.draft.saved(next,saved.version,saved.identity)}
    }finally{setLinkWriting(d,false)}
  }
  if(!local||!plan.insert){
    if(!putLink(d.record,d.link,label,href))throw new Error('无法在当前位置插入链接。')
  }else if(d.record.kind==='visual'){
    const rows=headingChoices(md.parse(fresh.text,{}))
    const index=rows.findIndex(r=>r.line===h.row.line)
    if(!putFixedVisualLink(d.record,index,id,d.link,label,href))throw new Error('标题位置已改变，请重新选择。')
  }else{
    const {from,to}=d.link
    const insert=linkText(label,href)
    if(plan.from>from&&plan.from<to)throw new Error('选择的位置与目标标题重合，请换一个位置插入链接。')
    const anchorFirst=plan.from<=from
    const changes=anchorFirst?[plan,{from,to,insert}]:[{from,to,insert},plan]
    const spec=changes.map(({from,to,insert})=>({from,to:to??from,insert}))
    const cm=d.record.editor,tx=cm.state.update({changes:spec,selection:{anchor:from+insert.length+(anchorFirst?plan.insert.length:0)},scrollIntoView:true,userEvent:'input'})
    if(!findHeading(headingChoices(md.parse(tx.newDoc.toString(),{})),id))throw new Error('请把链接插在普通正文中，不要改变目标标题的格式。')
    cm.dispatch(tx)
  }
  return true
}
let headingPicker=null
function hideHeadingPicker(){
  headingPicker=null
  $('heading-picker').hidden=true
  $('heading-picker-results').replaceChildren()
  $('heading-picker-status').textContent=''
}
function renderHeadingPicker(){
  const ctx=headingPicker
  if(!ctx||ctx.dialog!==editDialog)return
  const query=$('heading-picker-search').value.trim()
  const buttons=[]
  const add=(label,detail,action)=>{
    const b=node('button','btn',label);b.type='button'
    if(detail)b.append(node('small','',detail))
    b.onclick=action
    buttons.push(b)
  }
  if(ctx.kind==='notes'){
    for(const file of rankNotes(ctx.paths,query).filter(file=>ctx.dialog.id!=='embed-note'||file!==rel).slice(0,80)){
      add(file.split('/').at(-1),parentOf(file)||'项目根目录',()=>void chooseHeadingFile(ctx,file))
    }
  }else{
    const select=(anchor,label,row)=>{
      const href=headingHref(rel,ctx.file,anchor)
      if(!href)return
      $('edit-href').value=href
      if(!$('edit-label').value.trim())$('edit-label').value=label
      hideHeadingPicker();setFixedChoice(ctx,row)
      if(ctx.dialog.id==='embed-note'){
        $('edit-fixed-choice').hidden=true
        $('edit-error').textContent=row?.anchorConflict?'目标锚点重复，请改选其他标题。':
          row?.anchor?'将引用「'+row.label+'」。':'需要写入目标的固定锚点；插入时会要求确认。'
      }
      $('edit-apply').focus()
    }
    if(ctx.dialog.id!=='embed-note'&&ctx.file!==rel&&!query)add('链接到整篇笔记',ctx.file,()=>select('',ctx.file.split('/').at(-1).slice(0,-3)))
    const keys=query.toLowerCase().split(/\s+/)
    for(const row of ctx.rows.filter(r=>ctx.dialog.id!=='embed-note'||r.canPin).filter(r=>keys.every(k=>[...r.parents,r.label].join(' ').toLowerCase().includes(k))).slice(0,160)){
      const location=[...row.parents,'第 '+(row.line+1)+' 行'].join(' / ')
      add(row.label,'H'+row.depth+' · '+location,()=>select(row.slug,row.label,row))
    }
  }
  $('heading-picker-results').replaceChildren(...buttons)
  $('heading-picker-status').textContent=buttons.length?'':'没有找到匹配项。'
}
function startHeadingPicker(kind){
  if(!editDialog||!project||!draft)return
  if(!sync())return
  const ctx={kind,dialog:editDialog,project:project.id,paths:[],rows:[]}
  headingPicker=ctx
  $('heading-picker').hidden=false
  $('heading-picker-label').textContent=kind==='notes'?'搜索项目笔记':'搜索标题'
  $('heading-picker-search').value=''
  $('heading-picker-search').focus()
  $('heading-picker-results').replaceChildren()
  $('heading-picker-status').textContent='正在读取…'
  return ctx
}
async function chooseHeadingFile(ctx,file){
  if(!ctx||headingPicker!==ctx)return
  const next={...ctx,kind:'headings',file,rows:[]}
  headingPicker=next
  $('heading-picker-label').textContent='搜索标题'
  $('heading-picker-search').value=''
  $('heading-picker-search').focus()
  $('heading-picker-results').replaceChildren()
  $('heading-picker-status').textContent='正在读取标题…'
  try{
    const inMemory=file===rel?draft:tabs.find(ctx.project,file)?.draft
    const snapshot=ctx.dialog.id!=='embed-note'&&(file===rel||inMemory?.dirty)?inMemory:await api('read',ctx.project,file)
    const {text,version}=snapshot
    if(headingPicker!==next||project?.id!==ctx.project)return
    next.text=text;next.version=version;next.identity=snapshot.identity
    next.rows=headingChoices(md.parse(text,{}))
    renderHeadingPicker()
  }catch(e){if(headingPicker===next)$('heading-picker-status').textContent=errorText(e)}
}
$('heading-current').onclick=()=>void chooseHeadingFile(startHeadingPicker('headings'),rel)
$('heading-project').onclick=async()=>{
  const ctx=startHeadingPicker('notes')
  if(!ctx)return
  try{
    const paths=await api('notePaths',ctx.project)
    if(headingPicker!==ctx)return
    ctx.paths=paths.paths;renderHeadingPicker()
  }catch(e){if(headingPicker===ctx)$('heading-picker-status').textContent=errorText(e)}
}
$('heading-picker-search').oninput=renderHeadingPicker
$('heading-picker').addEventListener('keydown',e=>{
  if(e.isComposing)return
  const search=$('heading-picker-search')
  const b=[...$('heading-picker-results').children]
  if(e.key==='Enter'&&e.target===search){
    e.preventDefault();b[0]?.click()
  }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    if(!b.length)return
    e.preventDefault()
    const i=b.indexOf(document.activeElement)
    if(e.key==='ArrowUp'&&i===0)search.focus()
    else b[i<0?(e.key==='ArrowDown'?0:b.length-1):Math.max(0,Math.min(b.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus()
  }
})
$('edit-cancel').onclick=()=>{if(!editDialog?.writing)$('edit-dialog').close()}
$('edit-dialog').addEventListener('cancel',e=>{if(editDialog?.writing)e.preventDefault()})
$('edit-dialog').addEventListener('close',()=>{
  if($('edit-dialog').open)return
  const d=editDialog;editDialog=null;hideHeadingPicker();clearFixedHeading()
  if(d?.record===mounted)focusEditor(d.record)
})
async function runEditorAction(id){
  if(!draft||busy||saving||imagePending===draft)return
  if(id==='extract-note'){extractNote.open();return}
  if(id==='append-note'){void appendNote.open();return}
  if(id==='note-stamp'){noteStamps.open($('paragraph-button'));return}
  if(id==='embed-note'){await openReference();return}
  try{
    if(id==='formula-builder'){
      const record=mounted,apply=record&&captureFormulaInsertion(record,md)
      if(!apply){notice('请将光标放在可编辑段落。');return}
      formulaBuilder.open({apply:result=>record===mounted&&apply(result),opener:$('paragraph-button')})
      return
    }
    if(id==='table-chart'){
      const capture=mounted&&captureTableChart(mounted)
      if(!capture){notice('请将光标放进可以读取的表格。');return}
      tableChart.open({...capture,context:capture,opener:$('paragraph-button')})
      return
    }
    if(id==='rich-copy'){
      await api('copyRichText',editorRichClipboard(mounted))
      notice('已复制带格式的内容。','success')
      return
    }
    if(id==='citation'){
      if(!sync())return
      const p=project,d=draft
      let placement=sourceSelection(mounted,d.text)
      if(!placement&&mounted?.kind!=='split'){
        await setEditorMode('split')
        if(d===draft&&mounted)focusEditor(mounted)
        notice('已切换到双栏；请在原文中放置光标，再插入引用。')
        return
      }
      if(!placement)return
      citationPosition={project:p.id,draft:d,at:placement.to}
      await citationDialog.open()
      return
    }
    if(id==='code-settings'){
      $('settings-open').click()
      if($('settings').open)$('settings-code-nav').click()
      return
    }
    if(['footnote','reference-link','toc','front-matter'].includes(id)){
      if(!sync())return
      if(id==='footnote'&&mounted?.kind==='visual'){
        if(insertVisualFootnote(mounted,draft.text))afterCommand(mounted)
        else notice('请把光标放到可编辑的正文，再插入脚注。')
        return
      }
      let placement=sourceSelection(mounted,draft.text)
      if(id==='toc'){const to=frontMatterRange(draft.text)?.to??0;placement={from:to,to}}
      if(id==='front-matter')placement={from:0,to:0}
      if(mounted?.kind!=='split')await setEditorMode('split')
      if(!placement){
        notice('已切换到双栏以保留源码；请先在原文中放置光标，再选择此命令。')
        if(mounted)focusEditor(mounted)
        return
      }
      if(insertDocumentStructure(mounted,id,placement))afterCommand(mounted)
      else notice(id==='front-matter'?'已存在文档元数据，可直接在原文顶部编辑。':'当前位置不能插入此结构。')
      return
    }
    if(!mounted)await setEditorMode('split')
    const m=mounted
    if(!m)return
    if(id==='table'||id==='link'){openEditDialog(id,m);return}
    if(id==='code-lines'){
      const c=captureCodeLineHighlights(m)
      if(!c){notice('请先把光标放进可高亮的普通代码块。');return}
      codeLinesEdit={record:m,context:c}
      $('code-lines-input').value=formatHighlightLines(c.lines)
      $('code-lines-hint').textContent='输入行号或范围，留空清除。此代码块共有 '+c.lineCount+' 行。'
      $('code-lines-error').textContent=''
      $('code-lines-dialog').showModal();$('code-lines-input').select()
      return
    }
    if(id==='code-copy'||id==='code-language'){
      const c=codeBlockContext(m)
      if(!c){notice('请先把光标放进普通代码块。');return}
      if(id==='code-copy'){await api('copyText',c.body);notice('已复制当前代码。','success');focusEditor(m);return}
      codeLanguageEdit={record:m,context:c};$('code-language-input').value=c.language;$('code-language-error').textContent=''
      $('code-language-dialog').showModal();$('code-language-input').select()
      return
    }
    let ok
    if(id.startsWith('table/'))ok=applyTableAction(m,id.slice(6))
    else if(id==='formula-block')ok=insertParagraphBlock(m,'$$\nx^2\n$$',['code_block'])
    else if(id==='rule')ok=insertParagraphBlock(m,'---',['hr'])
    else if(id.startsWith('alert-'))ok=insertParagraphBlock(m,'> [!'+id.slice(6).toUpperCase()+']\n> 在这里输入内容。',['note_callout'])
    else ok=runEdit(m,id,{codeLanguage:codePrefs.get().defaultLanguage})
    if(ok)afterCommand(m);else focusEditor(m)
  }catch(e){reportError(e)}
}
$('code-language-form').onsubmit=e=>{
  e.preventDefault()
  if(codeLanguageEdit?.record!==mounted)return
  const language=$('code-language-input').value.trim().toLowerCase()
  if(!/^[a-z0-9+#_.-]{0,28}$/.test(language)||/^(?:plot|latex)$/.test(language)){
    $('code-language-error').textContent='请输入普通代码语言，例如 javascript、python，或留空。';return
  }
  if(!codeLanguageEdit.context.apply(language)){$('code-language-error').textContent='代码块已变更，请重新打开。';return}
  $('code-language-dialog').close()
  afterCommand(mounted)
}
$('code-language-cancel').onclick=()=>$('code-language-dialog').close()
$('code-language-dialog').addEventListener('close',()=>{
  const r=codeLanguageEdit?.record;codeLanguageEdit=null
  if(r&&r===mounted)focusEditor(r)
})
$('code-lines-form').onsubmit=e=>{
  e.preventDefault()
  if(codeLinesEdit?.record!==mounted)return
  const {context}=codeLinesEdit
  const lines=parseHighlightLines($('code-lines-input').value,context.lineCount)
  if(!lines){$('code-lines-error').textContent='请输入有效行号或范围，例如 2, 4-6。';return}
  if(!context.apply(lines)){$('code-lines-error').textContent='代码块已变更，请重新打开。';return}
  $('code-lines-dialog').close()
  afterCommand(mounted)
}
$('code-lines-cancel').onclick=()=>$('code-lines-dialog').close()
$('code-lines-dialog').addEventListener('close',()=>{
  const r=codeLinesEdit?.record;codeLinesEdit=null
  if(r&&r===mounted)focusEditor(r)
})
const paragraphMenu=initParagraphMenu({trigger:$('paragraph-button'),panel:$('paragraph-menu'),invoke:runEditorAction,
  context:()=>({table:tableMenuState(mounted),code:codeBlockContext(mounted)}),
  beforeOpen:()=>{
    if(transitionsBlocked()||loading||failedOpen)return false
    hideFormat();dismissManagementMenu();return true
  }
})
const editorContext=mountEditorContext({
  root:$('editor'),current:()=>mounted,blocked:()=>transitionsBlocked()||loading||failedOpen||composing,
  onOpen:()=>{hideFormat();dismissManagementMenu();paragraphMenu.close()},
  invoke:runEditorAction,
  clipboard:{write:text=>api('copyText',text),read:()=>api('readEditorClipboard'),rich:typeof window.notes.copyRichText==='function'},
  onChange:()=>sync(),notify:notice
})
mountTableDrag({root:$('editor'),current:()=>mounted,blocked:transitionsBlocked,onChange:sync})
mountInlineInk({root:$('editor'),current:()=>mounted,blocked:transitionsBlocked,onChange:sync,notify:notice,md,onLink:()=>runEditorAction('link')})
function hideFormat(){
  $('format-menu').hidden=true;$('format').setAttribute('aria-expanded','false')
}
for(const [id,label,key] of formatActions){
  const b=node('button');b.type='button'
  b.append(node('span','',label),node('kbd','',key))
  b.onclick=()=>{hideFormat();runEditorAction(id)}
  $('format-menu').append(b)
}
const plotButton=node('button','','插入函数图')
plotButton.type='button'
const labelFields=[0,1,2].map(i=>$('plot-label-'+i))
function finalPlotSource(source){return withPlotLabels(source,labelFields.map(el=>el.value))}
function updateWizardPreview(source,error){
  let valid=false,count=0
  if(source){
    const named=finalPlotSource(source)
    try{count=parsePlot(named).curves.length}catch{}
    valid=mountPlot($('plot-sample'),named,{anchors:value=>getWizardAnchors(stripPlotLabels(value))})
  }else $('plot-sample').replaceChildren()
  $('plot-labels').hidden=!count
  labelFields.forEach((el,i)=>{el.hidden=i>=count;el.previousElementSibling.hidden=el.hidden})
  $('plot-insert').disabled=!valid
  $('plot-form-error').textContent=error??''
}
const wizard=createPlotWizard({host:$('plot-wizard-host'),onChange:updateWizardPreview})
for(const field of labelFields)field.addEventListener('input',()=>updateWizardPreview(wizard.value()))
function showPlotDialog(record,apply,source){
  plotRecord={record,apply}
  $('plot-title').textContent=source==null?'插入函数图':'编辑函数图'
  $('plot-insert').textContent=source==null?'插入图块':'应用图块'
  let curves=[]
  try{if(source!=null)curves=parsePlot(source).curves}catch{}
  labelFields.forEach((field,i)=>{field.value=curves[i]?.caption??''})
  $('plot-labels').open=labelFields.some(field=>field.value)
  wizard.open(source==null?undefined:stripPlotLabels(source))
  $('plot-dialog').showModal();wizard.focus()
}
plotButton.onclick=()=>{
  hideFormat()
  if(transitionsBlocked()||!mounted||loading||failedOpen)return
  const record=mounted
  showPlotDialog(record,value=>putPlotBlock(record,value))
}
function editGraph(shell,owner,source){
  if(transitionsBlocked()||!mounted||loading||failedOpen)return
  const record=mounted,apply=owner?captureVisualPlot(record,owner,source):
    captureSourcePlot(record,Number(shell.dataset.plotFrom),Number(shell.dataset.plotTo),record.previewText)
  if(!apply){notice('图块正在更新，请等预览刷新后重试。');return}
  showPlotDialog(record,apply,source)
}
$('plot-cancel').onclick=()=>$('plot-dialog').close()
$('plot-dialog').addEventListener('close',()=>{
  const last=plotRecord?.record;plotRecord=null
  if(last&&last===mounted)focusEditor(last)
})
$('plot-form').onsubmit=e=>{
  e.preventDefault()
  const active=plotRecord
  if(!active||active.record!==mounted)return
  try{
    const source=wizard.value()
    if(typeof source!=='string')throw new Error('请先修正绘图参数。')
    const named=finalPlotSource(source)
    parsePlot(named)
    if(!active.apply(named))throw new Error('无法在当前位置写入函数图。')
    $('plot-dialog').close();afterCommand(active.record)
  }catch(e){$('plot-form-error').textContent=errorText(e)}
}
const flowButton=node('button','','插入流程图')
flowButton.type='button'
const flowchartWizard=mountFlowchartWizard({
  onInsert:source=>{
    const record=mounted
    if(!record||busy||saving||imagePending)return false
    if(!insertParagraphBlock(record,'```mermaid\n'+source+'\n```',['code_block']))return false
    afterCommand(record);return true
  },
  onClose:()=>{if(mounted)focusEditor(mounted)}
})
flowButton.onclick=()=>{
  hideFormat()
  if(!transitionsBlocked()&&mounted&&!loading&&!failedOpen)flowchartWizard.open()
}
$('format-menu').append(plotButton,flowButton)
const tablesGroup=node('div','format-table-group')
tablesGroup.setAttribute('role','group');tablesGroup.setAttribute('aria-label','表格操作')
tablesGroup.append(node('div','format-table-title','表格操作'))
for(const [action,label] of tableActions){
  const b=node('button','',label);b.type='button';b.dataset.action=action
  b.onclick=()=>{
    hideFormat()
    try{if(applyTableAction(mounted,action))afterCommand(mounted);else if(mounted)focusEditor(mounted)}
    catch(e){reportError(e)}
  }
  tablesGroup.append(b)
}
$('format-menu').append(tablesGroup)
$('format').onclick=()=>{
  if(!$('format-menu').hidden){hideFormat();return}
  if(!mounted){notice('请切换到可编辑的模式。');return}
  const table=tableMenuState(mounted)
  tablesGroup.hidden=!table
  for(const b of tablesGroup.querySelectorAll('button')){
    b.disabled=b.dataset.action==='row-delete'?!table?.rowDelete:b.dataset.action==='column-delete'?!table?.columnDelete:false
  }
  const rect=$('format').getBoundingClientRect(),panel=$('format-menu')
  panel.hidden=false
  panel.style.left=Math.max(6,Math.min(rect.left,innerWidth-panel.offsetWidth-6))+'px'
  const top=rect.bottom+4
  panel.style.top=top+'px';panel.style.maxHeight=Math.max(80,innerHeight-top-8)+'px'
  $('format').setAttribute('aria-expanded','true');panel.firstElementChild.focus()
}
document.addEventListener('pointerdown',e=>{
  if(!$('format-menu').contains(e.target)&&!$('format').contains(e.target))hideFormat()
})
$('format-menu').addEventListener('keydown',e=>{
  if(e.key==='Escape'){hideFormat();if(mounted)focusEditor(mounted)}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault()
    const choices=[...$('format-menu').querySelectorAll('button:not(:disabled)')].filter(b=>!b.closest('[hidden]'))
    const index=choices.indexOf(e.target),move=e.key==='ArrowDown'?1:-1
    choices[(index+move+choices.length)%choices.length]?.focus()
  }
})
window.addEventListener('resize',hideFormat)
window.addEventListener('compositionstart',()=>{composing=true;paintSaveState()},true)
function endComposition(){
  if(!composing)return
  composing=false
  visualSync.resume();paintSaveState()
}
window.addEventListener('compositionend',endComposition,true)
window.addEventListener('blur',endComposition)
window.addEventListener('keydown',e=>{
  if($('close-prompt').open)return
  if(closingRequested){e.preventDefault();return}
  if(composing||e.isComposing||noteReader.isOpen()||noteIntake.isOpen()||noteStamps.isOpen?.())return
  if(usageGuide?.isOpen()){
    if(e.key==='F1'||(e.ctrlKey||e.metaKey)&&['n','w','s','p','f','Tab',','].includes(e.key))e.preventDefault()
    return
  }
  if(e.key==='F1'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
    e.preventDefault()
    if(!e.repeat)openGuide(false)
    return
  }
  if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!/Mac/i.test(navigator.platform)&&['ArrowLeft','ArrowRight'].includes(e.key)&&
     !transitionsBlocked()&&!loading){
    const delta=e.key==='ArrowLeft'?-1:1
    if(project&&noteNavigation.peek(project.id,delta)){e.preventDefault();e.stopImmediatePropagation();navigateHistory(delta)}
    return
  }
  if(jots.shortcut(e)||quick.shortcut(e))return
  if(templatePicker.isOpen()){
    if((e.ctrlKey||e.metaKey)&&['Tab','w','s','n','p',','].includes(e.key==='Tab'?'Tab':e.key.toLowerCase()))e.preventDefault()
    return
  }
  if(quick.isOpen()||recovery.isOpen()||$('save-summary').open||releaseDialog.open||noteSnapshots.isOpen())return
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.code==='Comma'||e.key===',')){
    e.preventDefault();e.stopImmediatePropagation()
    if(!e.repeat&&!$('settings').open)$('settings-open').click()
    return
  }
  if($('settings').open){
    if((e.ctrlKey||e.metaKey)&&['Tab','w','s','n','f'].includes(e.key==='Tab'?'Tab':e.key.toLowerCase()))e.preventDefault()
    return
  }
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.key==='Tab'||e.key.toLowerCase()==='w')){
    e.preventDefault();e.stopImmediatePropagation()
    if(e.repeat||transitionsBlocked()||$('project-menu').hidden===false)return
    const rows=currentTabs(),i=rows.findIndex(t=>t.rel===rel)
    if(e.key==='Tab'&&rows.length>1){
      const next=i<0?(e.shiftKey?rows.length-1:0):(i+(e.shiftKey?-1:1)+rows.length)%rows.length
      openTreeNote(rows[next].rel,'editor')
    }
    else if(e.key.toLowerCase()==='w'&&!e.shiftKey)closeTab(rows[i])
    return
  }
  if(document.querySelector('dialog[open]'))return
  if(e.key==='Escape'&&(e.defaultPrevented||$('outline').contains(e.target)))return
  if(e.key==='Escape'&&!sideReference.element.contains(e.target)&&$('editor-mode-panel').hidden&&$('more-note-panel').hidden&&writingView.focused&&!focusSidebar.isOpen()&&!editorContext.isOpen()&&$('find-bar').hidden&&$('format-menu').hidden&&$('paragraph-menu').hidden&&$('width-menu').hidden&&$('tree-menu').hidden){
    e.preventDefault();writingView.setFocus(false,{moveFocus:true});return
  }
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==='f'&&mounted&&!loading&&!failedOpen){
    e.preventDefault();e.stopImmediatePropagation();navigation.openFind();return
  }
  if(e.key==='Tab'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&mounted?.kind==='split'&&e.target instanceof Element&&e.target.closest('#source-pane .cm-content')){
    if(runEdit(mounted,e.shiftKey?'list-outdent':'list-indent')||indentSourceCode(mounted,e.shiftKey,codePrefs.get().indentSize)){e.preventDefault();e.stopImmediatePropagation();return}
  }
  const id=keyboardCommand(e)
  if(!id)return
  const scoped=e.target instanceof Element&&e.target.closest('.ProseMirror,.cm-content')&&!e.target.closest('input,textarea,select')
  if(!['save','new','mode'].includes(id)&&(!scoped||!mounted))return
  if(id==='mode'&&!draft)return
  e.preventDefault();e.stopImmediatePropagation()
  if(e.repeat&&!['undo','redo'].includes(id))return
  if(id==='save')void save()
  else if(id==='new')createFromMenu('note')
  else if(id==='mode'){
    if(commandState().canSwitchMode)void setEditorMode(mounted?.kind==='split'?'visual':'split',true)
  }
  else runEditorAction(id)
},true)
function jumpTarget(el){
  if(!el)return false
  unfoldChapterTarget(el)
  const prior=$('editor').querySelector('.heading-jump')
  prior?.classList.remove('heading-jump')
  el.classList.add('heading-jump')
  el.scrollIntoView({block:'center'})
  setTimeout(()=>el.classList.remove('heading-jump'),1700)
  return true
}
function jumpRenderedHeading(scope,fragment){
  const targets=[...scope.querySelectorAll('[id],[data-note-heading]')]
  if(isStableHeadingId(fragment)){
    const matching=targets.filter(el=>el.id===fragment&&(el.classList.contains('note-stable-anchor')||el.dataset.noteStableHeading===fragment))
    if(matching.length!==1)return false
    const [target]=matching
    return jumpTarget(target.classList.contains('note-stable-anchor')?target.nextElementSibling:target)
  }
  return jumpTarget(targets.find(el=>el.id===fragment)||targets.find(el=>el.dataset.noteHeading===fragment))
}
function jumpToHeading(fragment){
  if(!draft||composing)return false
  if(!sync())return false
  const paper=$('editor').querySelector('.paper')
  const fixed=isStableHeadingId(fragment)
  const fixedRows=fixed?headingChoices(md.parse(draft.text,{})):null
  if(fixed&&!findHeading(fixedRows,fragment))return false
  const freshPreview=mounted?.kind!=='split'||!mounted.sourceOnly&&mounted.previewText===draft.text
  if(paper&&freshPreview&&jumpRenderedHeading(paper,fragment))return true
  if(paper&&!mounted)return false
  const rows=fixedRows??headingChoices(md.parse(draft.text,{}))
  const row=findHeading(rows,fragment)
  if(!row)return false
  if(mounted?.kind==='split'){
    const r=mounted,e=r.editor,l=e.state.doc.line(Math.min(row.line+1,e.state.doc.lines))
    e.dispatch({selection:{anchor:l.from},effects:EditorView.scrollIntoView(l.from,{y:'center'})})
    if(!r.manual)r.pendingAnchor=fragment
    return true
  }
  if(mounted?.kind==='visual'){
    const headings=[...paper.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(x=>!x.closest('.milkdown-code-block'))
    return jumpTarget(headings[rows.indexOf(row)])
  }
  return false
}
const headingMissing=fragment=>isStableHeadingId(fragment)?'固定锚点不存在或重复，请检查目标笔记。':'未找到链接指向的标题。'
function setLinkOrigin(value){
  linkOrigin=value
  $('return-link-origin').hidden=!value
  const button=$('link-return')
  button.hidden=!value
  button.toggleAttribute('data-search',Boolean(value?.fromSearch))
  button.querySelector('.link-caption').textContent=value?.fromSearch?'回原稿':'返回'
  button.title=value?(value.fromSearch?'回到原稿 ':'返回 ')+value.file:''
  button.querySelector('.link-source').replaceChildren(value?noteLabel(value.file.split('/').at(-1)):'')
  // The new return action can narrow the strip after the tab was selected.
  if(value)revealTab($('tabs'),$('tabs').querySelector('[data-active=true]'))
}
function captureLinkOrigin(anchor){
  navigation.remember()
  return {
    project:project.id,file:rel,mark:tabs.find(project.id,rel)?.mark??null,
    scrollTop:anchor.closest('.pane')?.scrollTop??null, inPreview:Boolean(anchor.closest('#preview')),
    split:mounted?.kind==='split'
  }
}
function restoreLinkScroll(origin,rendered=false){
  if(origin.scrollTop==null)return
  if(!rendered&&origin.inPreview&&mounted?.kind==='split'&&!mounted.manual&&mounted.previewText!==draft?.text){
    mounted.linkScrollOrigin=origin
    return
  }
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(rel!==origin.file||project?.id!==origin.project||(mounted?.kind==='split')!==origin.split)return
    const pane=origin.inPreview?$('preview')?.closest('.pane'):$('editor').querySelector('.paper')?.closest('.pane')
    if(pane)pane.scrollTop=origin.scrollTop
  }))
}
$('link-return').onclick=$('return-link-origin').onclick=()=>{
  const origin=linkOrigin
  if(!origin||origin.project!==project?.id||transitionsBlocked()||loading)return
  setLinkOrigin(null)
  if(origin.file===rel){
    if(origin.mark)navigation.mount(origin.mark)
    restoreLinkScroll(origin)
  }else openTreeNote(origin.file,'editor',{bookmark:origin.mark,linkReturn:origin})
}
document.addEventListener('click',e=>{
  const a=e.target instanceof Element?e.target.closest('a[href]'):null
  if(!a)return
  e.preventDefault()
  if(!$('editor').contains(a))return
  const editable=Boolean(a.closest('[contenteditable="true"]'))
  if(editable&&!e.ctrlKey&&!e.metaKey)return
  const raw=a.getAttribute('href')
  if(!raw||!project||!rel)return
  if(/^https?:\/\//i.test(raw)){
    void api('openWebLink',raw).catch(reportError)
    return
  }
  const dest=parseNoteDestination(rel,raw)
  if(!dest){notice('只能打开网页或当前项目内的相对 Markdown 链接。');return}
  if(dest.file===rel&&!dest.heading)return
  const origin=captureLinkOrigin(a)
  if(dest.file!==rel){openTreeNote(dest.file,'editor',{heading:dest.heading,linkOrigin:origin,departureCaptured:true});return}
  if(dest.heading){
    if(jumpToHeading(dest.heading))setLinkOrigin(origin)
    else notice(headingMissing(dest.heading))
  }
},true)
document.addEventListener('auxclick',e=>{
  if(e.target instanceof Element&&e.target.closest('a[href]'))e.preventDefault()
},true)
window.addEventListener('focus',()=>{
  if(project&&!busy)void drawTree()
  const right=$('preview')
  if(right&&mounted?.kind==='split'&&!mounted.manual&&!mounted.sourceOnly&&typeof window.notes.imagePreview==='function')
    for(const image of right.querySelectorAll('[data-note-image]'))showPreviewImage(image,project,rel,draft,true,true)
  if(mounted?.kind==='split'&&!mounted.manual&&!mounted.sourceOnly&&draft?.text.includes('inspiration:include')&&!transitionsBlocked()){
    const paper=$('preview')
    if(paper&&mounted.previewText===draft.text)decorateReferences(paper,{projectId:project.id,path:rel,text:draft.text},true,()=>paper.isConnected&&mounted?.previewText===draft?.text)
  }
})
window.addEventListener('pagehide',()=>navigation.remember())
let focusBeforeClose
window.notes.onClosePrompt?.(closePrompt.show)
window.notes.onCloseCheck?.(()=>{
  if(!sync())return {blocked:true,dirty:[],reason:visualSync.failed(mounted)?'conversion':'busy'}
  if(templateManager.blocked()){templateManager.unlocked();return {blocked:true,dirty:[]}}
  const writers=[identity,collections,inNoteBookmarks,templatePicker,citationDialog,projectTransfer,
    annotation,extractNote,appendNote,propertiesPanel,noteIntake,noteStamps,recovery,noteSnapshots,jots]
  if(saving||busy||exporting||editDialog?.writing||imagePending||writers.some(tool=>tool.working?.()))
    return {blocked:true,dirty:[]}
  closingRequested=true
  focusBeforeClose=document.activeElement
  document.querySelector('.window').inert=true
  for(const modal of document.querySelectorAll('dialog:not(#close-prompt)'))modal.inert=true
  const changed=tabs.dirty()
  const dirty=changed.map(tab=>{
    const p=projects.find(x=>x.id===tab.project);return displayPath(p,tab.rel)||tab.rel
  })
  const finish=()=>{
    if(!hasVault)return {blocked:false,dirty}
    const records=changed.map(tab=>({project:tab.project,rel:tab.rel}))
    return backups.flush().then(backupReady=>({blocked:false,dirty,records,backupReady}))
  }
  if(!jots.isOpen())return finish()
  return jots.flush().then(ok=>ok?finish():{blocked:true,dirty:[],reason:'jot'})
},()=>{
  closePrompt.dismiss()
  closingRequested=false;document.querySelector('.window').inert=false
  for(const modal of document.querySelectorAll('dialog'))modal.inert=false
  if(focusBeforeClose?.isConnected)focusBeforeClose.focus({preventScroll:true})
  focusBeforeClose=null
  paintSaveState();queueNativeToolsState()
})
async function readProjectNote(id,file){
  if(project?.id!==id)throw new Error('当前项目已切换。')
  const open=tabs.find(id,file)?.draft
  if(open&&open===draft)requireSync()
  if(open?.dirty)return {rel:file,text:open.text,version:open.version,identity:open.identity}
  return api('read',id,file)
}
function readSavedReference(id,file){
  if(project?.id!==id)return Promise.reject(new Error('当前项目已切换。'))
  return api('read',id,file)
}
function projectImage(id,file,url){
  const p=project
  return p?.id===id?assetFor(p,file,url,tabs.find(id,file)?.draft??null):Promise.resolve('')
}
sideReference=mountSideReference({
  hasDraft:(id,file)=>hasEdits(tabs.find(id,file)?.draft)||Boolean(recovery.find(id,file)),
  stage:$('editor-stage'),read:(p,file)=>api('read',p.id,file),
  render:(paper,text,p,file)=>{
    const snippet=shouldDeferPreview(text)?text.slice(0,100000):text
    renderSafeMarkdown(paper,snippet,80,'htmlAndMathml',false,bibliographies.get(p.id))
    if(snippet!==text)paper.prepend(node('p','side-reference-status','这篇笔记较大，仅显示开头。'))
    for(const img of paper.querySelectorAll('img[data-note-image]'))
      void assetFor(p,file,img.dataset.noteImage,null).then(url=>{if(img.isConnected&&url)img.src=url})
  }
})
const noteSnapshots=mountNoteSnapshots({
  api,canCreate:({id,rel:file})=>{
    return sync()&&!tabs.find(id,file)?.draft.dirty&&!recovery.find(id,file)
  },
  onRestored:async({id,rel:file})=>{
    if(project?.id===id){sideReference.reloadIf(project,[file]);await loadNote(file);await drawTree()}
  }
})
const noteIntake=mountNoteIntake({
  api,getDestination:()=>project?{id:project.id,rel:selected,name:project.name}:null,
  onImported:async(_result,dest)=>{if(project?.id===dest.id){const parts=dest.rel?dest.rel.split('/'):[];for(let i=1;i<=parts.length;i++)expanded.add(parts.slice(0,i).join('/'));await drawTree()}},
  openImported:(file,dest)=>{if(project?.id===dest.id)return openTreeNote(file)},notice
})
const noteReader=mountNoteReader({
  paperMode:identity.paperMode,
  api,readProjectNote,readProjectImage:projectImage,openWebLink:url=>api('openWebLink',url),notice,canIntake:()=>Boolean(project),
  renderMarkdown:(root,text,record)=>{
    renderSafeMarkdown(root,text,80,'htmlAndMathml',false,bibliographies.get(record.projectId))
    applyHeadingNumbers(root,numberHeadings.checked)
    if(record.projectId&&record.path)decorateReferences(root,{projectId:record.projectId,path:record.path,text},false,()=>root.isConnected,root)
    else readerContexts.delete(root)
  },
  onIntake:async id=>{
    if(!project){notice('请先打开要收录的项目，再从最近记录里重开这篇笔记。');return}
    const grant=await api('readerIntake',id)
    await noteIntake.open(grant)
  }
})
const noteStamps=mountNoteStamps({
  insertPng:(file,{alt}={})=>stageEditorImages([file],{type:'stamp',alt}),
  canInsert:()=>Boolean(mounted&&draft&&!busy&&!saving&&!loading&&!failedOpen&&!closingRequested),
  onInserted:()=>{if(mounted)focusEditor(mounted)}
})
const linkPeek=mountNoteLinkPeek({
  root:$('editor'),context:()=>project&&rel?{projectId:project.id,from:rel}:null,
  read:readProjectNote,headings:text=>headingChoices(md.parse(text,{})),blocked:()=>transitionsBlocked()||loading||failedOpen
})
const readerPeekRoot=document.querySelector('.nr-paper')
if(readerPeekRoot)mountNoteLinkPeek({
  root:readerPeekRoot,context:()=>{
    const context=readerContexts.get(readerPeekRoot)
    return context&&noteReader.isOpen()?{projectId:context.projectId,from:context.path}:null
  },read:readProjectNote,headings:text=>headingChoices(md.parse(text,{})),blocked:()=>!noteReader.isOpen()
})
const readerContexts=new WeakMap()

$('read-note').onclick=()=>{
  if(!project||!draft||transitionsBlocked()||loading)return
  if(!sync())return
  noteReader.openProject({projectId:project.id,path:rel,text:draft.text,name:rel.split('/').at(-1),label:project.name,trigger:$('read-note')})
}
window.notes.onDocumentDrop?.(result=>{
  if(!result.ok){notice(result.message||'无法打开拖入文件。','error');return}
  if(result.value?.kind==='intake'&&noteIntake.isOpen()&&!noteIntake.working()){void noteIntake.open(result.value.grant);return}
  if(transitionsBlocked()||loading){notice('当前操作完成后，请重新拖入文件。');return}
  if(result.value?.kind==='read'){noteReader.showExternal(result.value.record,$('project'));return}
  if(result.value?.kind==='intake'){
    if(!project){notice('请先打开接收文件的项目，再拖入要收录的文件。');return}
    void noteIntake.open(result.value.grant)
  }
})
function decorateReferences(root,context,interactive,current,readerRoot=null){
  const {projectId:id,path:file,text}=context
  if(readerRoot)readerContexts.set(readerRoot,context)
  if(!text.includes('inspiration:include'))return
  const feature=referencesByProject.get(id)??makeReferenceFeature(id)
  const previous=referenceScopes.get(root)
  const scope={id,file,text,current,interactive,rotate:0,files:[],fingerprints:previous?.fingerprints??new Map()}
  if(!readerRoot)referenceScopes.set(root,scope)
  void feature.decorate(root,{from:file,text,interactive,current:()=>current()&&(readerRoot||referenceScopes.get(root)===scope)}).then(rows=>{
    if(!readerRoot&&referenceScopes.get(root)===scope&&current()){
      scope.files=[...new Set(rows.map(row=>row.to).filter(Boolean))]
      imageViewer.bindPreview(root,{resolve:ref=>projectImage(id,file,ref),isCurrent:current})
    }
  }).catch(()=>{})

}
const referencesByProject=new Map(),referenceScopes=new WeakMap()
if(typeof window.notes.externalNoteProbe==='function'){
  let probing=false
  setInterval(async()=>{
    if(probing||document.visibilityState==='hidden'||transitionsBlocked()||loading||composing)return
    const root=$('preview'),scope=root&&referenceScopes.get(root)
    if(!scope?.interactive||!scope.files.length||!scope.current()||draft?.text!==scope.text)return
    const stillCurrent=()=>referenceScopes.get(root)===scope&&scope.current()&&draft?.text===scope.text&&!transitionsBlocked()&&!loading
    probing=true
    let changed=false
    try{
      for(let i=0;i<Math.min(3,scope.files.length)&&stillCurrent();i++){
        const file=scope.files[scope.rotate++%scope.files.length]
        const value=await api('externalNoteProbe',scope.id,file).then(r=>r.fingerprint,e=>'error:'+e.code)
        if(!stillCurrent())return
        if(!scope.fingerprints.has(file)||scope.fingerprints.get(file)!==value)changed=true
        scope.fingerprints.set(file,value)
      }
      if(changed&&stillCurrent())decorateReferences(root,{projectId:scope.id,path:scope.file,text:scope.text},true,scope.current)
    }finally{probing=false}
  },3500)
}
function makeReferenceFeature(id){
  const feature=createTransclusions({
    read:file=>readSavedReference(id,file),
    render:(shell,text,from)=>{
      renderSafeMarkdown(shell,text,60,'htmlAndMathml',false,bibliographies.get(id))
      for(const img of shell.querySelectorAll('[data-note-image]'))
        void projectImage(id,from,img.dataset.noteImage).then(url=>{if(url&&img.isConnected)img.src=url})
    },
    repair:record=>{if(project?.id===id)void openReference(record)},
    replace:async(record,excerpt)=>{
      if(project?.id!==id||rel!==record.from||!mounted||mounted.kind!=='split'||transitionsBlocked())return
      if(!replaceReference(record,excerpt))notice('引用所在位置已变更，请等待预览更新后再试。')
    }
  })
  if(referencesByProject.size>=16)referencesByProject.delete(referencesByProject.keys().next().value)
  referencesByProject.set(id,feature)
  return feature
}
function replaceReference(record,source){
  if(mounted?.kind!=='split'||rel!==record.from||draft.text.slice(record.start,record.end)!==record.raw)return false
  mounted.editor.dispatch({changes:{from:record.start,to:record.end,insert:source},
    selection:{anchor:record.start+source.length},annotations:isolateHistory.of('full'),scrollIntoView:true,userEvent:'input.paste'})
  afterCommand(mounted)
  return true
}
async function openReference(repair=null){
  if(!project||!draft||transitionsBlocked()||loading||failedOpen)return
  if(!sync())return
  const original=draft
  const requested=repair?null:sourceSelection(mounted,draft.text)
  if(mounted?.kind!=='split')await setEditorMode('split')
  if(mounted?.kind!=='split'||draft!==original||transitionsBlocked())return
  if(!requested&&!repair){
    notice('已切换到双栏，请在原文放置光标，再插入正文引用。')
    return
  }
  if(repair&&(repair.from!==rel||draft.text.slice(repair.start,repair.end)!==repair.raw)){
    notice('引用位置已变化，请等待预览更新。');return
  }
  const doc=mounted.editor.state.doc
  const at=repair?.start??doc.lineAt(requested.to).to
  openEditDialog('embed-note',mounted)
  const d=editDialog
  d.embed={from:at,to:repair?.end??at,text:draft.text,repair}
  $('edit-title').textContent=repair?'重新定位正文引用':'引用另一篇正文'
  $('edit-apply').textContent=repair?'更新引用':'插入引用'
  $('heading-current').hidden=true;for(const id of ['edit-label','edit-href'])$(id).parentElement.hidden=true
  $('heading-project').click()
}
async function commitReference(d){
  const h=d.heading,range=d.embed
  if(!h||!range||h.file===rel||h.project!==project?.id||d.record!==mounted||d.source!==draft||draft.text!==range.text)
    throw new Error('请重新选择另一篇笔记的标题。')
  if(h.row.anchorConflict)throw new Error('目标固定锚点重复，无法安全定位。')
  if(!h.row.anchor&&!d.confirmed){
    d.confirmed=true
    $('edit-error').textContent='需要在「'+h.file+'」添加固定锚点。再次确认才会写入。'
    $('edit-apply').textContent='确认写入并'+(range.repair?'更新':'插入')
    return false
  }
  const target=tabs.find(h.project,h.file)?.draft
  if(!h.row.anchor&&(target?.dirty||recovery.find(h.project,h.file)))
    throw new Error('目标笔记有草稿，请先处理后再创建锚点。')
  setLinkWriting(d,true)
  try{
    const latest=await readSavedReference(h.project,h.file)
    if(editDialog!==d||d.record!==mounted||draft.text!==range.text||latest.text!==h.text||latest.version!==h.version||latest.identity!==h.identity)
      throw new Error('文件已变更，请重新选择标题。')
    let fixed=h.row.anchor
    if(!fixed){
      do{fixed='section-'+crypto.randomUUID().replaceAll('-','').slice(0,16)}while(latest.text.includes(fixed))
    }
    const marker=makeTransclusion(rel,h.file,fixed)
    if(!marker)throw new Error('无法创建这条正文引用。')
    const pad=range.repair?'':range.from?'\n\n':''
    const suffix=range.repair?'':range.to<draft.text.length?'\n\n':'\n'
    const insert=pad+marker+suffix
    const proposed=draft.text.slice(0,range.from)+insert+draft.text.slice(range.to)
    if(!findTransclusions(proposed).some(x=>x.start===range.from+pad.length&&x.href===headingHref(rel,h.file,fixed)))
      throw new Error('请在普通正文中插入引用，不能放入代码块或列表内部。')
    if(!h.row.anchor){
      if(target?.dirty||recovery.find(h.project,h.file))throw new Error('目标新增了草稿，未写入固定锚点。')
      const anchor=anchorInsertion(latest.text,h.row,fixed)
      const next=latest.text.slice(0,anchor.from)+anchor.insert+latest.text.slice(anchor.from)
      if(!findHeading(headingChoices(md.parse(next,{})),fixed))throw new Error('无法安全地插入固定锚点。')
      const saved=await api('save',h.project,h.file,latest.version,next,[],latest.identity)
      sideReference.reloadIf({id:h.project},[h.file])
      if(target){target.edit(next);target.saved(next,saved.version,saved.identity)}
    }
    d.record.editor.dispatch({changes:{from:range.from,to:range.to,insert},selection:{anchor:range.from+insert.length},
      annotations:isolateHistory.of('full'),scrollIntoView:true,userEvent:'input.paste'})
    return true
  }finally{setLinkWriting(d,false)}
}
$('external-note-check').onclick=()=>{if(draft&&externalChanges.has(draft)&&!transitionsBlocked()&&sync()){showDialog('conflict')}}
if(typeof window.notes.externalNoteProbe==='function'){
  const monitor=createExternalNoteRefresh({
    getScope:()=>project&&!transitionsBlocked()&&!loading&&!failedOpen&&!exporting?
      {projectId:project.id,active:tabs.find(project.id,rel)??null,tabs:currentTabs()}:null,
    read:(id,file)=>api('read',id,file),probe:(id,file)=>api('externalNoteProbe',id,file),syncActive:sync,
    onClean:async({tab,result,active})=>{
      const target=tab.draft
      sideReference.reloadIf(project,[tab.rel])
      const changed=target.text!==result.text
      const visible=active&&target===draft
      const keepFocus=visible&&changed?captureExternalCaret(mounted):null
      if(visible&&changed)navigation.remember()
      tab.draft.edit(result.text);tab.draft.saved(result.text,result.version,result.identity);externalChanges.delete(target)
      if(visible&&changed){
        await paintEditor(tab.mark)
        if(draft===target)restoreExternalCaret(mounted,keepFocus)
      }
      if(visible)status()
    },
    onConflict:({tab,kind,active})=>{
      externalChanges.set(tab.draft,kind)
      if(active&&tab.draft===draft)status()
    },
    onAvailable:({tab,active})=>{
      externalChanges.delete(tab.draft)
      if(active&&tab.draft===draft)status()
    }
  })
  monitor.start()
}

let usageGuide
function openGuide(tour){
  if(transitionsBlocked()||loading)return
  hideProjectMenu();hideFormat();dismissManagementMenu()
  usageGuide??=createUsageGuide(()=>{if(mounted)focusEditor(mounted)})
  if(tour)usageGuide.tour()
  else usageGuide.browse()
}
const nativeToolActions=Object.freeze({
  'open-single':()=>void noteReader.recent($('project')),
  'quick-open':()=>void quick.begin(),
  'new-note':()=>createFromMenu('note'),
  'new-folder':()=>createFromMenu('folder'),
  'from-template':()=>templatePicker.open(project,selected),
  'batch-intake':()=>void noteIntake.open(),
  'project-tags':()=>{if(sync())noteTags.open()},
  'table-converter':()=>tableConverter.open(),
  'screenshot-annotator':()=>annotation.open(),
  'usage-guide':()=>openGuide(false)
})
function availableNativeTools(){
  const commands=commandState()
  if(commands.blocked||loading)return []
  const ids=[]
  if(typeof window.notes.readerRecent==='function')ids.push('open-single')
  if(commands.canCreate)ids.push('new-note')
  if(project){
    if(typeof window.notes.notePaths==='function')ids.push('quick-open')
    if(commands.canCreate)ids.push('new-folder')
    if(!failedOpen&&typeof window.notes.templateList==='function')ids.push('from-template')
    if(!failedOpen&&typeof window.notes.intakePick==='function')ids.push('batch-intake')
    if(typeof window.notes.noteTagHeads==='function')ids.push('project-tags')
  }
  return ids.concat('table-converter','screenshot-annotator','usage-guide')
}
let lastNativeControls=null,nativeControlsQueued=false
const windowTools=$('window-tools')
if(typeof window.notes.openNativeTools==='function'){
  $('window-caption').hidden=false
  windowTools.onclick=async()=>{
    if(windowTools.getAttribute('aria-expanded')==='true'||!availableNativeTools().length)return
    const {left} = windowTools.getBoundingClientRect()
    const {bottom} = $('window-caption').getBoundingClientRect()
    windowTools.setAttribute('aria-expanded','true')
    try{await api('openNativeTools',{x:left,y:bottom})}
    catch(error){reportError(error)}
    finally{windowTools.setAttribute('aria-expanded','false')}
  }
}
function queueNativeToolsState(){
  if(nativeControlsQueued||!window.notes.setNativeToolsAvailable)return
  nativeControlsQueued=true
  queueMicrotask(()=>{
    nativeControlsQueued=false
    const next=availableNativeTools(),key=next.join(',')
    windowTools.disabled=!next.length
    if(key===lastNativeControls)return
    lastNativeControls=key
    void window.notes.setNativeToolsAvailable(next).catch(()=>{if(lastNativeControls===key)lastNativeControls=null})
  })
}
window.notes.onNativeTool?.(id=>{
  if(typeof id!=='string'||!Object.hasOwn(nativeToolActions,id)||!availableNativeTools().includes(id))return
  hideProjectMenu();hideFormat();dismissManagementMenu()
  nativeToolActions[id]()
  queueNativeToolsState()
})
new MutationObserver(()=>{
  paintSaveState()
  queueNativeToolsState()
}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']})
let launchReady=false,launchDraining=false,launchRetry,launchBuffered
async function acceptLaunch(record){
  if(record.kind==='error'){notice(record.message,'error');return}
  if(record.kind==='read'){noteReader.showExternal(record.record,$('project'));return}
  if(record.kind==='project'){
    if(project?.id!==record.project.id)await openProject(record.project,{skipLast:true})
    if(project?.id!==record.project.id)return
    if(rel!==record.rel||loading||failedOpen)await loadNote(record.rel)
    else focusActiveTab()
  }
}
function dispatchLaunch(){
  if(!launchReady||launchDraining||!window.notes.nextLaunchNote)return
  clearTimeout(launchRetry)
  if(transitionsBlocked()||loading){launchRetry=setTimeout(dispatchLaunch,460);return}
  launchDraining=true
  void (async()=>{
    const next=launchBuffered??await api('nextLaunchNote')
    if(!next)return
    if(transitionsBlocked()||loading){launchBuffered=next;launchRetry=setTimeout(dispatchLaunch,460);return}
    launchBuffered=null
    await acceptLaunch(next)
    launchRetry=setTimeout(dispatchLaunch,0)
  })().catch(reportError).finally(()=>{launchDraining=false})
}
window.notes.onLaunchNote?.(dispatchLaunch)
let initialLaunch
void run(async()=>{
  projects=await api('projects')
  await recovery.init()
  if(window.notes.nextLaunchNote)initialLaunch=await api('nextLaunchNote').catch(e=>{reportError(e);return null})
  let last
  try{last=localStorage.getItem('activeProject')}catch{}
  if(initialLaunch?.kind==='project')await acceptLaunch(initialLaunch)
  else{
    if(projects.length)await openProject(projects.find(p=>p.id===last)||projects[0],{skipLast:Boolean(initialLaunch),waitForLast:true})
    else{await paintEditor();await drawTree()}
    if(initialLaunch)await acceptLaunch(initialLaunch)
    else if(!recovery.isOpen())recovery.open()
  }
}).then(()=>{
  launchReady=true;dispatchLaunch()
  // Let Chromium submit the first populated frame before showing the native window.
  if(window.notes.workspacePainted)requestAnimationFrame(()=>requestAnimationFrame(()=>window.notes.workspacePainted()))
})

