import { useEffect, useRef } from 'preact/hooks'

export function usePolling(check: (signal: AbortSignal) => Promise<void>, everyMs: number, active: boolean): void {
  const latestCheck = useRef(check)
  latestCheck.current = check

  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let inFlight: AbortController | undefined

    function scheduleNext() {
      if (!stopped && document.visibilityState !== 'hidden') timer = setTimeout(() => void run(), everyMs)
    }

    async function run() {
      timer = undefined
      const controller = new AbortController()
      inFlight = controller
      try {
        await latestCheck.current(controller.signal)
      } catch {}
      if (stopped) return
      inFlight = undefined
      scheduleNext()
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer)
        timer = undefined
      } else if (timer === undefined && inFlight === undefined) {
        void run()
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    scheduleNext()
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      inFlight?.abort()
    }
  }, [active, everyMs])
}
