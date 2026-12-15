/**
 * Counts of routing operations, for tests that check how work grows with the graph instead of how long it takes.
 * Internal: nothing in the package entry exports it, and routing results never depend on it.
 */
export interface RoutingWork {
  /** Index nodes and boxes compared with a search region. */
  boxesVisited: number
  /** Boxes given to an exact geometry test. */
  exactTests: number
  /** Curve side pairs tested against obstacles. */
  curvesTested: number
  /** Placed lanes, or groups of placed lanes, read while spacing a lane. */
  lanesVisited: number
  /** Lanes placed, over all placement rounds. */
  lanesPlaced: number
  /** Routes built, over all placement rounds. */
  routesBuilt: number
  /** Drawn checks made, over all placement rounds. */
  drawnChecks: number
  rounds: number
  passes: number
}

export const emptyRoutingWork = (): RoutingWork => ({ boxesVisited: 0, exactTests: 0, curvesTested: 0, lanesVisited: 0, lanesPlaced: 0, routesBuilt: 0, drawnChecks: 0, rounds: 0, passes: 0 })

/** The counts being collected, if any. */
export const routingWork: { current?: RoutingWork } = {}

/** Run `action` and return what it counted. */
export function measureRoutingWork(action: () => void): RoutingWork {
  const previous = routingWork.current
  const work = emptyRoutingWork()
  routingWork.current = work
  try { action() } finally { routingWork.current = previous }
  return work
}
