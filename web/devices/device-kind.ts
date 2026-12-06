export function deviceKind(identifier: string): 'phone' | 'tablet' {
  return identifier.startsWith('iPad') ? 'tablet' : 'phone'
}
