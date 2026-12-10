import './helpers/dom.ts'
import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact'
import { PairDialog } from '../web/devices/pair-dialog.tsx'

const address = 'http://192.168.1.20:7875'
const code = { id: 'code-1', code: '7KQ2-M9XD-PL4R', expiresAt: '2026-12-05T12:03:00.000Z' }

interface Call {
  path: string
  method: string
  reply: (body: unknown, status?: number) => Promise<void>
  fail: () => Promise<void>
}

let now: number
let calls: Call[]
let visibility: string

beforeEach(() => {
  now = 1_000_000
  calls = []
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  mock.method(Date, 'now', () => now)
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  mock.method(globalThis, 'fetch', (path: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
    calls.push({
      path,
      method: init.method ?? 'GET',
      reply: (body, status = 200) => act(async () => {
        resolve(Response.json(body, { status }))
        await new Promise((done) => setImmediate(done))
      }),
      fail: () => act(async () => {
        reject(new TypeError('fetch failed'))
        await new Promise((done) => setImmediate(done))
      }),
    })
  }))
})

afterEach(() => {
  mock.timers.reset()
  mock.restoreAll()
  Reflect.deleteProperty(document, 'visibilityState')
})

const checks = () => calls.filter((call) => call.method === 'GET')
const tick = (ms: number) => act(() => { mock.timers.tick(ms) })

async function showQrCode() {
  fireEvent.click(screen.getByRole('button', { name: 'Show QR code' }))
  await act(() => {})
}

async function goLive() {
  await showQrCode()
  await calls[0].reply(code, 201)
}

const statusText = () => document.querySelector('[role="status"]')?.textContent

function renderDialog(props: { address?: string, username?: string } = {}) {
  const onClose = mock.fn<(signedIn: boolean) => void>()
  render(<PairDialog open address={address} username="alex" onClose={onClose} {...props} />)
  const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Pair a device' })
  const steps = within(dialog).getAllByRole('listitem')
  assert.equal(steps.length, 3)
  return { dialog, onClose, steps }
}

test('PairDialog is a dialog labeled Pair a device, with its three steps in a list', () => {
  const { dialog, steps } = renderDialog()
  const list = within(dialog).getByRole('list')
  assert.ok(list.tagName === 'OL')
  assert.equal(list.getAttribute('role'), 'list')
  assert.deepEqual(steps.map((step) => step.querySelector('.step-title')?.textContent), [
    'Install Pawlaroid on the iPhone or iPad',
    'Scan a pairing code',
    'In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”',
  ])
})

test('each step’s mark is hidden, since the list numbers the steps: a check, then 2 and 3', () => {
  const { steps } = renderDialog()
  const marks = steps.map((step) => step.querySelector('.step-mark'))
  assert.deepEqual(marks.map((mark) => mark?.getAttribute('aria-hidden')), ['true', 'true', 'true'])
  assert.deepEqual(marks.map((mark) => mark?.textContent), ['', '2', '3'])
})

test('step 1 is ticked: a check mark, a hidden Done, and the App Store badge as an image', () => {
  const [step] = renderDialog().steps
  assert.ok(step.classList.contains('step--done'))
  assert.ok(step.querySelector('.step-mark svg'))
  assert.ok(within(step).getByText('Without it, the Camera app shows “No usable data found” and nothing to tap.'))
  assert.equal(step.querySelector('.visually-hidden')?.textContent, 'Done')
  assert.ok(step.lastElementChild?.lastElementChild === step.querySelector('.visually-hidden'))
  assert.ok(within(step).getByRole('img', { name: 'Download on the App Store' }))
  assert.equal(within(step).queryAllByRole('link').length, 0)
  assert.equal(step.getAttribute('aria-current'), null)
})

test('step 2 is the current step and holds the Show QR code button', () => {
  const [, step] = renderDialog().steps
  assert.equal(step.getAttribute('aria-current'), 'step')
  assert.ok(step.classList.contains('step--current'))
  assert.ok(within(step).getByRole('button', { name: 'Show QR code' }))
  assert.equal(step.querySelector('.visually-hidden')?.getAttribute('role'), 'status')
})

test('step 3 quotes the whole origin and the username, and is neither current nor ticked', () => {
  const [, , step] = renderDialog().steps
  assert.ok(within(step).getByText('In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”'))
  assert.ok(within(step).getByText('Nothing uploads until you do.'))
  assert.equal(step.getAttribute('aria-current'), null)
  assert.ok(step.querySelector('.visually-hidden') === null)
  assert.ok(!step.classList.contains('step--done'))
})

test('step 3 follows address and username, and keeps an https origin whole', () => {
  const [, , step] = renderDialog({ address: 'https://pawlaroid.example.com', username: 'sam' }).steps
  assert.equal(step.querySelector('.step-title')?.textContent, 'In the app, confirm “Back up to https://pawlaroid.example.com as sam?”')
})

test('exactly one step is current, and only step 1 is ticked', () => {
  const { steps } = renderDialog()
  assert.deepEqual(steps.map((step) => step.getAttribute('aria-current')), [null, 'step', null])
  assert.deepEqual(steps.map((step) => step.querySelector('.visually-hidden')?.textContent === 'Done'), [true, false, false])
})

test('before Show QR code is pressed there is no tile, no time left, no Done and no request, but the live region is already in the page, empty', () => {
  const { dialog } = renderDialog()
  assert.ok(dialog.querySelector('.qr-tile') === null)
  assert.ok(dialog.querySelector('.time-left') === null)
  assert.ok(dialog.querySelector('.popover-foot') === null)
  assert.equal(within(dialog).queryAllByRole('button', { name: 'Done' }).length, 0)
  assert.equal(calls.length, 0)
  assert.equal(statusText(), '')
})

test('Show QR code goes to Making a code: one POST, the button gone, the tile spinning, and the time left empty', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  assert.deepEqual(calls.map((call) => [call.method, call.path]), [['POST', '/api/v1/pairing-codes']])
  assert.equal(within(dialog).queryAllByRole('button', { name: 'Show QR code' }).length, 0)
  assert.ok(dialog.querySelector('.qr-tile--sunken .spinner'))
  assert.equal(statusText(), 'Making a code')
  assert.equal(dialog.querySelector('.time-left')?.textContent, '')
  assert.ok(dialog.querySelector('.time-left .time-left-empty'))
})

test('the code arriving goes to Live: the QR of the pairing link, 3:00 left, and Code ready, 3 minutes left', async () => {
  const { dialog } = renderDialog()
  await goLive()
  assert.ok(within(dialog).getByRole('img', { name: 'QR code to pair the Pawlaroid app' }))
  assert.ok(dialog.querySelector('.qr-tile--sunken') === null)
  assert.equal(dialog.querySelector('.time-left')?.textContent, '3:00 left')
  assert.equal(statusText(), 'Code ready, 3 minutes left')
  assert.equal(dialog.querySelectorAll('.qr-tile').length, 1)
  assert.equal(dialog.querySelector('.step--current')?.querySelector('.step-title')?.textContent, 'Scan a pairing code')
})

test('the time left counts down while Live, and takes the warning tone at 30 seconds and under', async () => {
  const { dialog } = renderDialog()
  await goLive()
  now += 150_000
  await tick(1000)
  assert.equal(dialog.querySelector('.time-left')?.textContent, '0:30 left')
  assert.ok(dialog.querySelector('.time-left .pill--warning'))
})

test('the time left is in the accent tone above 30 seconds', async () => {
  const { dialog } = renderDialog()
  await goLive()
  now += 149_000
  await tick(1000)
  assert.equal(dialog.querySelector('.time-left')?.textContent, '0:31 left')
  assert.ok(dialog.querySelector('.time-left .pill--accent'))
  assert.ok(dialog.querySelector('.time-left .pill--warning') === null)
})

test('Done appears with Show QR code, held out of sight but in the footer while the code is made, then shown when Live', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  const done = within(dialog).getByRole('button', { name: 'Done', hidden: true })
  assert.ok(done.closest('.popover-foot') !== null)
  assert.ok(done.hasAttribute('data-held'))
  assert.ok(done.classList.contains('button--primary'))
  await calls[0].reply(code, 201)
  assert.ok(within(dialog).getByRole('button', { name: 'Done' }) === done)
  assert.ok(!done.hasAttribute('data-held'))
})

test('Done calls onClose(false)', async () => {
  const { dialog, onClose } = renderDialog()
  await goLive()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false]])
})

test('focus moves to the tile when Show QR code goes away, and stays on it when the QR comes in', async () => {
  const { dialog } = renderDialog()
  within(dialog).getByRole('button', { name: 'Show QR code' }).focus()
  await showQrCode()
  const tile = dialog.querySelector('.qr-tile')
  assert.ok(document.activeElement === tile)
  await calls[0].reply(code, 201)
  assert.ok(document.activeElement === dialog.querySelector('.qr-tile'))
})

test('while Live it checks every 2 seconds, and stops while the tab is hidden and checks again when it is back', async () => {
  renderDialog()
  await goLive()
  await tick(2000)
  assert.equal(checks().length, 1)
  await checks()[0].reply({ status: 'pending', device: null })
  visibility = 'hidden'
  document.dispatchEvent(new Event('visibilitychange'))
  await tick(10_000)
  assert.equal(checks().length, 1)
  visibility = 'visible'
  await act(() => { document.dispatchEvent(new Event('visibilitychange')) })
  assert.equal(checks().length, 2)
})

test('every way of closing goes back to Start for the next time, and sends nothing more', async () => {
  const closers: Record<string, (dialog: HTMLDialogElement) => void> = {
    '✕': (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Close' })),
    'Done': (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Done' })),
    'Escape': (dialog) => dialog.close(),
    'a tap outside': (dialog) => {
      fireEvent.pointerDown(dialog)
      fireEvent.click(dialog)
    },
  }
  for (const [name, close] of Object.entries(closers)) {
    calls = []
    const view = render(<PairDialog open address={address} username="alex" onClose={() => {}} />)
    const dialog = screen.getByRole<HTMLDialogElement>('dialog', { name: 'Pair a device' })
    await goLive()
    close(dialog)
    await act(() => {})
    await tick(10_000)
    assert.ok(within(dialog).getByRole('button', { name: 'Show QR code', hidden: true }), `after ${name}`)
    assert.ok(dialog.querySelector('.qr-tile') === null, `after ${name}`)
    assert.ok(dialog.querySelector('.popover-foot') === null, `after ${name}`)
    assert.equal(statusText(), '', `after ${name}`)
    assert.deepEqual(calls.map((call) => call.method), ['POST'], `after ${name}`)
    view.unmount()
  }
})

test('closing while the code is being made ends the request, so the code arriving later does not show', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  await act(() => {})
  await calls[0].reply(code, 201)
  await tick(10_000)
  assert.ok(within(dialog).getByRole('button', { name: 'Show QR code' }))
  assert.ok(dialog.querySelector('.qr-tile') === null)
  assert.deepEqual(calls.map((call) => call.method), ['POST'])
})

test('PairDialog calls onClose(false) for ✕, for Escape and for a tap outside', () => {
  const { dialog, onClose } = renderDialog()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false]])
  dialog.close()
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false], [false]])
  fireEvent.pointerDown(dialog)
  fireEvent.click(dialog)
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false], [false], [false]])
})

test('from Making a code on, Or pair manually shows the address and the code beside their copy buttons', async () => {
  const { dialog } = renderDialog()
  assert.ok(dialog.querySelector('.manual-pairing') === null)
  await goLive()
  const manual = dialog.querySelector<HTMLElement>('.manual-pairing')
  assert.ok(manual)
  assert.equal(manual.querySelector('.field-label')?.textContent, 'Or pair manually')
  assert.equal(manual.querySelector('code')?.textContent, address)
  assert.deepEqual([...manual.querySelectorAll('.code-box')].map((box) => box.textContent), ['7KQ2', 'M9XD', 'PL4R'])
  const copyAddress = within(manual).getByRole('button', { name: 'Copy address' })
  assert.ok(copyAddress.classList.contains('button--tertiary'))
  assert.ok(copyAddress.classList.contains('button--neutral'))
  const copyCode = within(manual).getByRole<HTMLButtonElement>('button', { name: 'Copy code' })
  assert.ok(copyCode.classList.contains('button--secondary'))
  assert.ok(copyCode.classList.contains('button--neutral'))
  assert.equal(copyCode.disabled, false)
})

test('while the code is made, the boxes are empty and Copy code is off, and Copy address is on', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  assert.deepEqual([...dialog.querySelectorAll('.code-box')].map((box) => box.className), Array(3).fill('code-box code-box--waiting'))
  assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy code' }).disabled, true)
  assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy address' }).disabled, false)
  await calls[0].reply(code, 201)
  assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy code' }).disabled, false)
})

test('Copy code copies the code with its dashes, and Copy address the origin', async () => {
  const copied: string[] = []
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text: string) => { copied.push(text); return Promise.resolve() } }, configurable: true })
  const { dialog } = renderDialog()
  await goLive()
  for (const name of ['Copy code', 'Copy address']) {
    fireEvent.click(within(dialog).getByRole('button', { name }))
    await act(() => Promise.resolve())
  }
  Reflect.deleteProperty(navigator, 'clipboard')
  assert.deepEqual(copied, ['7KQ2-M9XD-PL4R', address])
})

const manualStatus = (dialog: HTMLElement) => dialog.querySelector('.manual-pairing > [role="status"]')?.textContent

async function failToCopy(name: string, presses = 1) {
  Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
  Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true })
  try {
    const { dialog } = renderDialog()
    await goLive()
    const title = dialog.querySelector('.step-title')
    if (title) window.getSelection()?.selectAllChildren(title)
    const said: (string | undefined)[] = []
    for (let press = 0; press < presses; press++) {
      fireEvent.click(within(dialog).getByRole('button', { name }))
      await act(() => Promise.resolve())
      said.push(manualStatus(dialog))
    }
    return { dialog, said, selected: window.getSelection()?.toString() }
  } finally {
    Reflect.deleteProperty(navigator, 'clipboard')
    Reflect.deleteProperty(document, 'execCommand')
  }
}

test('when Copy code fails both ways, the code as shown is selected and nothing else, and a live region says to copy it by hand', async () => {
  const { dialog, selected } = await failToCopy('Copy code')
  assert.equal(selected, '7KQ2M9XDPL4R')
  assert.equal(manualStatus(dialog), "Couldn't copy. The code is selected, so copy it by hand.")
})

test('when Copy address fails both ways, the address is selected and a live region says to copy it by hand', async () => {
  const { dialog, selected } = await failToCopy('Copy address')
  assert.equal(selected, address)
  assert.equal(manualStatus(dialog), "Couldn't copy. The address is selected, so copy it by hand.")
})

test('a second failure within 5 seconds changes the live region’s text, so it is read again', async () => {
  const { said } = await failToCopy('Copy code', 3)
  const words = "Couldn't copy. The code is selected, so copy it by hand."
  assert.deepEqual(said, [words, `${words}\u00a0`, words])
})

test('the words about copying by hand are said for 5 seconds, then cleared', async () => {
  const { dialog } = await failToCopy('Copy code')
  await tick(4999)
  assert.notEqual(manualStatus(dialog), '')
  await tick(1)
  assert.equal(manualStatus(dialog), '')
})

const unreached = "Couldn't reach Pawlaroid. Check your connection and try again."
const problem = 'Pawlaroid had a problem. Try again.'
const reason = '.qr-status p:not(.qr-status-title)'

async function failToMakeCode(how: 'unreachable' | { status: number, body: unknown }) {
  const view = renderDialog()
  await showQrCode()
  if (how === 'unreachable') await calls[0].fail()
  else await calls[0].reply(how.body, how.status)
  return view
}

test('when the server can’t be reached, Failed says Couldn’t make a code, the reason and Try again, on the same tile', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  const tile = dialog.querySelector('.qr-tile')
  await calls[0].fail()
  assert.ok(dialog.querySelector('.qr-tile') === tile)
  assert.ok(tile?.classList.contains('qr-tile--sunken'))
  assert.equal(tile?.querySelector('.qr-status-title')?.textContent, "Couldn't make a code")
  assert.equal(tile?.querySelector(reason)?.textContent, unreached)
  assert.ok(within(dialog).getByRole('button', { name: 'Try again' }))
  assert.equal(statusText(), `Couldn't make a code. ${unreached}`)
  assert.ok(dialog.querySelector('.spinner') === null)
})

test('a 500 with an error shows the server’s words, and without one shows Pawlaroid had a problem', async () => {
  for (const [body, words] of [[{ error: 'Pairing is paused. Try in 15 minutes.' }, 'Pairing is paused. Try in 15 minutes.'], [{}, problem], [{ error: '' }, problem]] as const) {
    calls = []
    const { dialog } = await failToMakeCode({ status: 500, body })
    assert.equal(dialog.querySelector(reason)?.textContent, words)
    assert.equal(statusText(), `Couldn't make a code. ${words}`)
    await act(() => cleanup())
  }
})

test('in Failed there is no time left, no Or pair manually and no Done, and Close still works', async () => {
  const { dialog, onClose } = await failToMakeCode('unreachable')
  assert.ok(dialog.querySelector('.time-left') === null)
  assert.ok(dialog.querySelector('.manual-pairing') === null)
  assert.ok(dialog.querySelector('.popover-foot') === null)
  assert.equal(within(dialog).queryAllByRole('button', { name: 'Done', hidden: true }).length, 0)
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  await act(() => {})
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false]])
  assert.ok(within(dialog).getByRole('button', { name: 'Show QR code', hidden: true }))
  assert.ok(dialog.querySelector('.qr-tile') === null)
  assert.equal(statusText(), '')
})

test('Try again makes a new code: one more POST, Making a code with focus on the same tile, then Live', async () => {
  const { dialog } = await failToMakeCode('unreachable')
  const tile = dialog.querySelector('.qr-tile')
  within(dialog).getByRole('button', { name: 'Try again' }).focus()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }))
  await act(() => {})
  assert.deepEqual(calls.map((call) => call.method), ['POST', 'POST'])
  assert.equal(within(dialog).queryAllByRole('button', { name: 'Try again' }).length, 0)
  assert.ok(dialog.querySelector('.qr-tile') === tile)
  assert.ok(document.activeElement === tile)
  assert.ok(dialog.querySelector('.qr-tile--sunken .spinner'))
  assert.equal(statusText(), 'Making a code')
  const done = within(dialog).getByRole('button', { name: 'Done', hidden: true })
  assert.ok(done.hasAttribute('data-held'))
  await calls[1].reply(code, 201)
  assert.ok(within(dialog).getByRole('img', { name: 'QR code to pair the Pawlaroid app' }))
  assert.equal(dialog.querySelector('.time-left')?.textContent, '3:00 left')
  assert.ok(dialog.querySelector('.manual-pairing'))
  assert.ok(!done.hasAttribute('data-held'))
  assert.equal(statusText(), 'Code ready, 3 minutes left')
})

test('a failure with focus in Or pair manually, which goes, moves focus to the tile', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  within(dialog).getByRole('button', { name: 'Copy address' }).focus()
  await calls[0].fail()
  assert.ok(dialog.querySelector('.manual-pairing') === null)
  assert.ok(document.activeElement === dialog.querySelector('.qr-tile'))
})

test('a failure with focus on Close, which stays, leaves it there', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  const close = within(dialog).getByRole('button', { name: 'Close' })
  close.focus()
  await calls[0].fail()
  assert.ok(document.activeElement === close)
})

test('the code arriving leaves focus where it was, such as on Copy address', async () => {
  const { dialog } = renderDialog()
  await showQrCode()
  const copyAddress = within(dialog).getByRole('button', { name: 'Copy address' })
  copyAddress.focus()
  await calls[0].reply(code, 201)
  assert.ok(document.activeElement === copyAddress)
})

test('Try again can fail again, and say the new reason', async () => {
  const { dialog } = await failToMakeCode('unreachable')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }))
  await act(() => {})
  await calls[1].reply({ error: 'Pairing is paused.' }, 429)
  assert.equal(dialog.querySelector(reason)?.textContent, 'Pairing is paused.')
  assert.equal(statusText(), "Couldn't make a code. Pairing is paused.")
  assert.ok(dialog.querySelector('.popover-foot') === null)
})

const ways: Record<string, () => Promise<void>> = {
  'the countdown reaching 0': async () => {
    now += 180_000
    await tick(1000)
    await checks()[0].reply({ status: 'pending', device: null })
  },
  'a check saying expired': async () => {
    await tick(2000)
    await checks()[0].reply({ status: 'expired', device: null })
  },
}

async function runOut(way: string) {
  const view = renderDialog()
  await goLive()
  await ways[way]()
  return view
}

for (const way of Object.keys(ways)) {
  test(`Expired, after ${way}: the pill, the struck-through code, Copy code off and Copy address on`, async () => {
    const { dialog } = await runOut(way)
    assert.equal(dialog.querySelector('.time-left')?.textContent, 'Expired')
    assert.ok(dialog.querySelector('.time-left .pill--warning'))
    assert.ok([...dialog.querySelectorAll('.code-box')].every((box) => box.classList.contains('code-box--expired')))
    assert.equal(dialog.querySelector('.code-boxes > .visually-hidden')?.textContent, 'Expired code: 7 K Q 2, M 9 X D, P L 4 R')
    assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy code' }).disabled, true)
    assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy address' }).disabled, false)
    assert.equal(dialog.querySelector('code')?.textContent, address)
  })

  test(`Expired, after ${way}: the crumbled QR is hidden from screen readers, with Codes last 3 minutes. and New code, and the region says Code expired`, async () => {
    const { dialog } = await runOut(way)
    const tile = dialog.querySelector('.qr-tile')
    assert.ok(tile?.classList.contains('qr-tile--sunken'))
    assert.equal(tile?.querySelector('svg.qr-code--crumbled')?.getAttribute('aria-hidden'), 'true')
    assert.equal(within(dialog).queryAllByRole('img', { name: 'QR code to pair the Pawlaroid app' }).length, 0)
    assert.ok(within(dialog).getByText('Codes last 3 minutes.'))
    assert.ok(within(dialog).getByRole('button', { name: 'New code' }).querySelector('svg'))
    assert.equal(statusText(), 'Code expired')
  })

  test(`Expired, after ${way}: no Done, and nothing more is checked`, async () => {
    const { dialog } = await runOut(way)
    assert.ok(dialog.querySelector('.popover-foot') === null)
    const sent = calls.length
    await tick(10_000)
    assert.equal(calls.length, sent)
  })

  test(`New code, after ${way}, makes a new code: one more POST, Making a code with focus on the same tile, then Live`, async () => {
    const { dialog } = await runOut(way)
    const tile = dialog.querySelector('.qr-tile')
    within(dialog).getByRole('button', { name: 'New code' }).focus()
    fireEvent.click(within(dialog).getByRole('button', { name: 'New code' }))
    await act(() => {})
    const posts = calls.filter((call) => call.method === 'POST')
    assert.equal(posts.length, 2)
    assert.equal(within(dialog).queryAllByRole('button', { name: 'New code' }).length, 0)
    assert.ok(dialog.querySelector('.qr-tile') === tile)
    assert.ok(document.activeElement === tile)
    assert.equal(statusText(), 'Making a code')
    assert.deepEqual([...dialog.querySelectorAll('.code-box')].map((box) => box.className), Array(3).fill('code-box code-box--waiting'))
    await posts[1].reply({ ...code, id: 'code-2', code: 'AAAA-BBBB-CCCC' }, 201)
    assert.ok(within(dialog).getByRole('img', { name: 'QR code to pair the Pawlaroid app' }))
    assert.equal(dialog.querySelector('.time-left')?.textContent, '3:00 left')
    assert.deepEqual([...dialog.querySelectorAll('.code-box')].map((box) => box.textContent), ['AAAA', 'BBBB', 'CCCC'])
    assert.equal(within(dialog).getByRole<HTMLButtonElement>('button', { name: 'Copy code' }).disabled, false)
    assert.equal(statusText(), 'Code ready, 3 minutes left')
  })
}

test('the live region says Code expired once, and not again on later renders', async () => {
  renderDialog()
  await goLive()
  now += 150_000
  await tick(1000)
  const region = document.querySelector('[role="status"]')
  assert.equal(region?.textContent, '30 seconds left')
  const said = [region?.textContent]
  const listen = () => { if (said.at(-1) !== region?.textContent) said.push(region?.textContent) }
  now += 30_000
  await tick(1000)
  listen()
  for (const check of checks()) await check.reply({ status: 'pending', device: null })
  listen()
  for (let second = 0; second < 10; second++) {
    await tick(1000)
    listen()
  }
  assert.deepEqual(said, ['30 seconds left', 'Code expired'])
})

test('when the code runs out, focus on Copy code or Done, which turn off or go away, moves to the tile', async () => {
  for (const name of ['Copy code', 'Done']) {
    calls = []
    const { dialog } = renderDialog()
    await goLive()
    const target = within(dialog).getByRole('button', { name })
    target.focus()
    assert.ok(document.activeElement === target, `before, on ${name}`)
    await ways['the countdown reaching 0']()
    assert.ok(document.activeElement === dialog.querySelector('.qr-tile'), `after, from ${name}`)
    await act(() => cleanup())
  }
})

test('when the code runs out, focus on the tile, Copy address or ✕, which stay, is left where it is', async () => {
  for (const name of ['Copy address', 'Close', 'the tile']) {
    calls = []
    const { dialog } = renderDialog()
    await goLive()
    const target = name === 'the tile' ? dialog.querySelector<HTMLElement>('.qr-tile') : within(dialog).getByRole('button', { name })
    target?.focus()
    await ways['the countdown reaching 0']()
    assert.ok(document.activeElement === target, `on ${name}`)
    await act(() => cleanup())
  }
})

const iphone = { id: 6, name: 'Alex’s iPhone' }
const signInWays: Record<string, () => Promise<void>> = {
  'a check saying used': async () => {
    await tick(2000)
    await checks()[0].reply({ status: 'used', device: iphone })
  },
  'the check at 0 saying used': async () => {
    now += 180_000
    await tick(1000)
    await checks()[0].reply({ status: 'used', device: iphone })
  },
}

async function signIn(way: string) {
  const view = renderDialog()
  await goLive()
  await signInWays[way]()
  return view
}

const closers: Record<string, (dialog: HTMLDialogElement) => void> = {
  '✕': (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Close' })),
  'Done': (dialog) => fireEvent.click(within(dialog).getByRole('button', { name: 'Done' })),
  'Escape': (dialog) => dialog.close(),
  'a tap outside': (dialog) => {
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
  },
}

for (const way of Object.keys(signInWays)) {
  test(`Signed in, after ${way}: step 2 is ticked and keeps its title, and step 3 is the current step`, async () => {
    const { steps } = await signIn(way)
    const [, scan, confirm] = steps
    assert.ok(scan.classList.contains('step--done'))
    assert.ok(scan.querySelector('.step-mark svg'))
    assert.equal(scan.querySelector('.step-title')?.textContent, 'Scan a pairing code')
    assert.equal(scan.querySelector('.step-body')?.lastElementChild?.textContent, 'Done')
    assert.deepEqual(steps.map((step) => step.getAttribute('aria-current')), [null, null, 'step'])
    assert.ok(confirm.classList.contains('step--current'))
    assert.equal(confirm.querySelector('.step-mark')?.textContent, '3')
    assert.equal(confirm.querySelector('.step-title')?.textContent, 'In the app, confirm “Back up to http://192.168.1.20:7875 as alex?”')
  })

  test(`Signed in, after ${way}: the QR stays, hidden from screen readers and for CSS to hide, with a tick; the time left and Or pair manually are gone, Done is shown, and the region says Signed in`, async () => {
    const { dialog } = await signIn(way)
    const svg = dialog.querySelector('.qr-tile > svg.qr-code')
    assert.ok(svg?.classList.contains('qr-code--signed-in'))
    assert.equal(svg?.getAttribute('aria-hidden'), 'true')
    assert.equal(svg?.getAttribute('role'), null)
    assert.equal(svg?.getAttribute('aria-label'), null)
    assert.equal(within(dialog.querySelector<HTMLElement>('.qr-tile') ?? dialog).queryAllByRole('img').length, 0)
    assert.ok(dialog.querySelector('.qr-tile--signed-in > svg.qr-tick[aria-hidden="true"]'))
    assert.ok(dialog.querySelector('.time-left') === null)
    assert.ok(dialog.querySelector('.manual-pairing') === null)
    assert.equal(within(dialog).queryAllByRole('button', { name: /^Copy/ }).length, 0)
    const done = within(dialog).getByRole('button', { name: 'Done' })
    assert.ok(done.closest('.popover-foot') !== null)
    assert.ok(!done.hasAttribute('data-held'))
    assert.equal(statusText(), 'Signed in')
  })

  test(`Signed in, after ${way}: nothing more is checked, and the words are not said again`, async () => {
    await signIn(way)
    const sent = calls.length
    await tick(10_000)
    assert.equal(calls.length, sent)
    assert.equal(statusText(), 'Signed in')
  })

  test(`Signed in, after ${way}: every way of closing says a device signed in, and goes back to Start`, async () => {
    for (const [name, close] of Object.entries(closers)) {
      calls = []
      const { dialog, onClose } = await signIn(way)
      close(dialog)
      await act(() => {})
      assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[true]], `after ${name}`)
      assert.ok(within(dialog).getByRole('button', { name: 'Show QR code', hidden: true }), `after ${name}`)
      assert.equal(statusText(), '', `after ${name}`)
      assert.ok(dialog.querySelector('.qr-tile') === null, `after ${name}`)
      assert.equal(dialog.querySelectorAll('.step--done').length, 1, `after ${name}`)
      await act(() => cleanup())
    }
  })
}

test('while the code is Live, Done, ✕, Escape and a tap outside each say no device signed in', async () => {
  for (const [name, close] of Object.entries(closers)) {
    calls = []
    const { dialog, onClose } = renderDialog()
    await goLive()
    close(dialog)
    assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[false]], `after ${name}`)
    await act(() => cleanup())
  }
})

test('a code made after a sign-in has been closed is Live, and closing it says no device signed in', async () => {
  const { dialog, onClose } = await signIn('a check saying used')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
  await act(() => {})
  await showQrCode()
  await calls.filter((call) => call.method === 'POST')[1].reply({ ...code, id: 'code-2' }, 201)
  assert.ok(within(dialog).getByRole('img', { name: 'QR code to pair the Pawlaroid app' }))
  assert.equal(statusText(), 'Code ready, 3 minutes left')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Done' }))
  assert.deepEqual(onClose.mock.calls.map((call) => call.arguments), [[true], [false]])
})

test('when a code is used, focus on the tile, Copy code or Copy address, which go, moves to Done', async () => {
  for (const name of ['the tile', 'Copy code', 'Copy address']) {
    calls = []
    const { dialog } = renderDialog()
    await goLive()
    const target = name === 'the tile' ? dialog.querySelector<HTMLElement>('.qr-tile') : within(dialog).getByRole('button', { name })
    target?.focus()
    assert.ok(document.activeElement === target, `before, on ${name}`)
    await signInWays['a check saying used']()
    assert.equal(dialog.contains(target ?? null), name === 'the tile', `${name} is still in the page only if it is the tile`)
    assert.ok(document.activeElement === within(dialog).getByRole('button', { name: 'Done' }), `after, from ${name}`)
    await act(() => cleanup())
  }
})

test('when a code is used, focus on ✕ or on Done, which stay, is left where it is', async () => {
  for (const name of ['Close', 'Done']) {
    calls = []
    const { dialog } = renderDialog()
    await goLive()
    const target = within(dialog).getByRole('button', { name })
    target.focus()
    await signInWays['a check saying used']()
    assert.ok(document.activeElement === target, `on ${name}`)
    await act(() => cleanup())
  }
})

test('when the check at 0 says used, focus on Copy code, which turns off, moves to Done', async () => {
  const { dialog } = renderDialog()
  await goLive()
  within(dialog).getByRole('button', { name: 'Copy code' }).focus()
  await signInWays['the check at 0 saying used']()
  assert.ok(document.activeElement === within(dialog).getByRole('button', { name: 'Done' }))
})
