import type { TargetedFocusEvent, TargetedKeyboardEvent } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { Icon } from './icon.tsx'
import { applyTheme, currentTheme, type Theme } from './theme.ts'

const themes: Theme[] = ['auto', 'light', 'dark']
const titles: Record<Theme, string> = { auto: 'Auto', light: 'Light', dark: 'Dark' }
const icons: Record<Theme, typeof Icon.Auto> = { auto: Icon.Auto, light: Icon.Sun, dark: Icon.Moon }
const steps:Record<string, number | undefined> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

export function ThemePicker() {
  const [theme, setTheme] = useState(currentTheme)
  const [open, setOpen] = useState(false)
  const picker = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeTimer = useRef(0)

  function show(next: boolean, { returnFocus = false } = {}) {
    clearTimeout(closeTimer.current)
    setOpen(next)
    if (!next && returnFocus) trigger.current?.focus()
  }

  function pick(value: Theme) {
    applyTheme(value)
    setTheme(value)
    closeTimer.current = window.setTimeout(() => show(false, { returnFocus: true }), 200)
  }

  function moveFocus(event: TargetedKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) return show(false, { returnFocus: true })
    const step = steps[event.key]
    const options = [...panel.current!.children] as HTMLElement[]
    const index = options.indexOf(document.activeElement as HTMLElement)
    if (step === undefined || index === -1) return
    event.preventDefault()
    options[(index + step + options.length) % options.length].focus()
  }

  function closeOnFocusOutside(event: TargetedFocusEvent<HTMLDivElement>) {
    if (event.relatedTarget !== null && !event.currentTarget.contains(event.relatedTarget as Node)) show(false)
  }

  useLayoutEffect(() => {
    if (open) panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    function closeOnPointerOutside(event: PointerEvent) {
      if (!picker.current?.contains(event.target as Node)) show(false)
    }
    document.addEventListener('pointerdown', closeOnPointerOutside)
    return () => document.removeEventListener('pointerdown', closeOnPointerOutside)
  }, [open])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  return (
    <div class="theme-picker" data-open={open || undefined} onKeyDown={moveFocus} onFocusOut={closeOnFocusOutside} ref={picker}>
      <button class="theme-picker-trigger" type="button" aria-expanded={open} aria-controls="theme-options" aria-label={`Theme: ${titles[theme]}`} onClick={() => show(!open)} ref={trigger}>
        <span class="theme-picker-icons">
          {themes.map((value) => {
            const ThemeIcon = icons[value]
            return <ThemeIcon key={value} data-icon={value} />
          })}
          <Icon.Close data-icon="close" />
        </span>
      </button>
      <div class="theme-picker-options" id="theme-options" role="group" aria-label="Theme" inert={!open} ref={panel}>
        {themes.map((value) => {
          const ThemeIcon = icons[value]
          return (
            <button key={value} class="theme-picker-option" type="button" value={value} aria-pressed={value === theme} title={titles[value]} onClick={() => pick(value)}>
              <ThemeIcon />
              <span class="visually-hidden">{titles[value]}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
