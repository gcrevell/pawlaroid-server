export interface SpinnerProps {
  label: string
  size?: 'small' | 'large'
}

export function Spinner({ label, size = 'small' }: SpinnerProps) {
  return (
    <span class="labeled-spinner">
      <span class={size === 'large' ? 'spinner spinner--lg' : 'spinner'} aria-hidden="true" />
      {label}
    </span>
  )
}
