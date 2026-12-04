export function matchPath(routePath: string, pathname: string): Record<string, string> | undefined {
  const routeSegments = routePath.split('/')
  const segments = pathname.split('/')
  if (routeSegments.length !== segments.length) return undefined
  const params: Record<string, string> = {}
  for (const [index, routeSegment] of routeSegments.entries()) {
    const segment = segments[index]
    const name = /^\{(.+)\}$/.exec(routeSegment)?.[1]
    if (name === undefined) {
      if (segment !== routeSegment) return undefined
    } else {
      if (segment === '') return undefined
      params[name] = segment
    }
  }
  return params
}
