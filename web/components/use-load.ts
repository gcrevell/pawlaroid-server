import { useCallback, useEffect, useState, type Dispatch, type StateUpdater } from 'preact/hooks'

export type LoadState<Loaded extends object> =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | ({ status: 'ready' } & Loaded)

/** Calls `load` again whenever it changes, so pass a function that stays the same between renders. */
export function useLoad<Loaded extends object>(load: (signal: AbortSignal) => Promise<Loaded>): {
  state: LoadState<Loaded>
  setState: Dispatch<StateUpdater<LoadState<Loaded>>>
  retry: () => void
} {
  const [state, setState] = useState<LoadState<Loaded>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const canRetry = state.status === 'failed'

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    void load(signal)
      .then((loaded): LoadState<Loaded> => ({ status: 'ready', ...loaded }))
      .catch((err: unknown): LoadState<Loaded> => ({ status: 'failed', error: err instanceof Error ? err.message : String(err) }))
      .then((next) => {
        if (signal.aborted) return
        setState(next)
        controller.abort() // stops the calls still out after one has failed
      })
    return () => controller.abort()
  }, [load, attempt])

  const retry = useCallback(() => {
    if (!canRetry) return
    setState({ status: 'loading' })
    setAttempt((count) => count + 1)
  }, [canRetry])

  return { state, setState, retry }
}
