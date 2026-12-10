import { useEffect, useRef } from 'react'

/**
 * Closes a dialog on Escape, unless Escape is meant for a text box or menu inside it (they cancel their own edit
 * first); a second Escape then closes. Only the newest open dialog listens, see `stack`.
 */
const stack: symbol[] = []
export function useEscapeToClose(onClose: () => void) {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const me = Symbol('dialog')
    stack.push(me)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || stack[stack.length - 1] !== me) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
        t.blur()
        return
      }
      close.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(me), 1)
    }
  }, [])
}
