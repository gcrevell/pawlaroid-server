import { afterEach } from 'node:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register()

// Imported after register(): screen binds to document.body when the library loads.
const { act, cleanup } = await import('@testing-library/preact')
// Preact runs useEffect cleanups after paint, so outside act they'd run in the next test.
afterEach(() => act(() => cleanup()))
