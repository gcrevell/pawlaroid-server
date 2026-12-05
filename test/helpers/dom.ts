import { afterEach } from 'node:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'

GlobalRegistrator.register()

// Imported after register(): screen binds to document.body when the library loads.
const { cleanup } = await import('@testing-library/preact')
afterEach(cleanup)
