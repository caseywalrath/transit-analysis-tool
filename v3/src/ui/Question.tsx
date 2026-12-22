import { useSyncExternalStore } from 'react'
import { Button } from './controls/Button.tsx'
import { Dialog } from './controls/Dialog.tsx'
import { asking } from './projects.ts'

/** The question being asked, if there is one. */
export function QuestionHost() {
  const { question } = useSyncExternalStore(asking.subscribe, asking.get)
  if (!question) return null
  const close = () => asking.set({ question: null })
  return (
    <Dialog
      title={question.title}
      onClose={close}
      actions={
        <>
          <Button onClick={close}>Cancel</Button>
          <Button
            kind="danger"
            onClick={() => {
              close()
              question.onConfirm()
            }}
          >
            {question.action}
          </Button>
        </>
      }
    />
  )
}
