import { afterEach } from 'node:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

// Node's own, because happy-dom's AbortSignal.timeout keeps a test file running until the time is up.
const { AbortController, AbortSignal, DOMException } = globalThis
GlobalRegistrator.register()
Object.assign(globalThis, { AbortController, AbortSignal, DOMException })

// Imported after register(): screen binds to document.body when the library loads.
const { act, cleanup } = await import('@testing-library/preact')
// Preact runs useEffect cleanups after paint, so outside act they'd run in the next test.
afterEach(() => act(() => cleanup()))
