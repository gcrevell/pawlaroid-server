export interface SpinnerProps {
  label: string
  large?: boolean
}

export function Spinner({ label, large = false }: SpinnerProps) {
  return (
    <span class="labeled-spinner">
      <span class={large ? 'spinner spinner--lg' : 'spinner'} aria-hidden="true" />
      {label}
    </span>
  )
}
