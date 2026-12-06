import { useEffect, useRef, useState } from 'preact/hooks'
import { CopyButton } from '../components/copy-button.tsx'
import { CodeBoxes } from './code-boxes.tsx'

export interface ManualPairingProps {
  address: string // the pairing address's origin
  code: string | null // null while the code is being made
  expired: boolean
}

const saidForMs = 5000

function select(...nodes: Node[]) {
  const range = document.createRange()
  const last = nodes[nodes.length - 1]
  range.setStart(nodes[0], 0)
  range.setEnd(last, last.childNodes.length)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

export function ManualPairing({ address, code, expired }: ManualPairingProps) {
  const addressText = useRef<HTMLElement>(null)
  const codeBoxes = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [said, setSaid] = useState('')

  useEffect(() => () => clearTimeout(timer.current), [])

  const say = (words: string) => {
    // Screen readers only read a region again when its text changes, so a repeat gets a trailing no-break space.
    setSaid((saying) => saying === words ? `${words}\u00a0` : words)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setSaid(''), saidForMs)
  }

  const addressFailed = () => {
    if (addressText.current) select(addressText.current)
    say("Couldn't copy. The address is selected, so copy it by hand.")
  }

  const codeFailed = () => {
    const boxes = codeBoxes.current?.querySelectorAll('.code-box')
    if (boxes?.length) select(...boxes)
    say("Couldn't copy. The code is selected, so copy it by hand.")
  }

  return (
    <div class="manual-pairing">
      <span class="field-label">Or pair manually</span>
      <div class="manual-address">
        <span>Server</span>
        <code ref={addressText}>{address}</code>
        <CopyButton text={address} label="Copy address" look="icon" onCopyFail={addressFailed} />
      </div>
      <div class="manual-code">
        <div ref={codeBoxes}><CodeBoxes code={code} expired={expired} /></div>
        <CopyButton text={code ?? ''} label="Copy code" look="outlined" disabled={code === null || expired} onCopyFail={codeFailed} />
      </div>
      <span class="visually-hidden" role="status">{said}</span>
    </div>
  )
}
