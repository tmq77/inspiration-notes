// Loading blocks edits, but a user may still choose a different note.
// A keyboard save must flush even when the change event hasn't arrived yet.
export function editorCommands({
  project,draft,dirty,pending,anyDirty,lightEditor,
  busy,saving,imagePending,composing,closingRequested,modal,loading,failedOpen
}){
  const blocked=Boolean(busy||saving||imagePending||composing||closingRequested||modal)
  const ready=!blocked&&!loading&&!failedOpen
  const canFlush=Boolean(ready&&project&&draft)
  return {
    blocked,canFlush,
    canCreate:ready,
    canSave:canFlush&&Boolean(dirty||pending),
    canSaveAll:Boolean(ready&&project&&(dirty||anyDirty||pending)),
    canSwitchMode:canFlush&&!lightEditor
  }
}
