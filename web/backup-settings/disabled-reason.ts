import type { SectionResponse, SettingResponse } from '../api/types.ts'

export function disabledReason({ disabledWhen }: SettingResponse, sections: SectionResponse[]): string | undefined {
  if (!disabledWhen) return undefined
  const other = sections.flatMap(({ settings }) => settings).find(({ key }) => key === disabledWhen.key)
  return other?.value === disabledWhen.is ? disabledWhen.message : undefined
}
