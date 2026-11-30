// The workbench's live check runs off the main thread: the solver may take seconds on a three-move problem.
import { verify, problems, type WorkDraft } from './works'

self.onmessage = (e: MessageEvent<{ id: number; draft: WorkDraft }>) => {
  const { id, draft } = e.data
  const bad = problems({ ...draft, name: draft.name || '이름', stars: draft.stars || 1 })
  const result = bad.length ? { bad } : { verdict: verify(draft, 8000) }
  ;(self as unknown as Worker).postMessage({ id, ...result })
}
