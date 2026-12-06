export interface CodeBoxesProps {
  code: string | null
  expired: boolean
}

const waiting = '····'

function spokenCode(code: string, expired: boolean) {
  const groups = code.split('-').map((group) => [...group].join(' ')).join(', ')
  return expired ? `Expired code: ${groups}` : groups
}

export function CodeBoxes({ code, expired }: CodeBoxesProps) {
  const groups = code === null ? [waiting, waiting, waiting] : code.split('-')
  const state = code === null ? ' code-box--waiting' : expired ? ' code-box--expired' : ''
  return (
    <div class="code-boxes">
      {groups.map((group, index) => <span key={index} class={`code-box${state}`} aria-hidden="true">{group}</span>)}
      {code !== null && <span class="visually-hidden">{spokenCode(code, expired)}</span>}
    </div>
  )
}
