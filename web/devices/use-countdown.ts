import { useEffect, useState } from 'preact/hooks'

export function useCountdown(deadline: number | null): number | null {
  const [, setTicks] = useState(0)

  useEffect(() => {
    if (deadline === null) return
    const timer = setInterval(() => setTicks((ticks) => ticks + 1), 1000)
    return () => clearInterval(timer)
  }, [deadline])

  return deadline === null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
}
