import EasyStar from 'easystarjs';

export interface PathPoint {
  x: number;
  y: number;
}

export class Pathfinder {
  private easystar: EasyStar.js;
  private ready = false;
  private gridData: number[][] = [];

  constructor() {
    this.easystar = new EasyStar.js();
    this.easystar.setAcceptableTiles([0]);
    // No diagonals — movement follows hallways and connectors cleanly
  }

  setGrid(grid: readonly (readonly number[])[]): void {
    // EasyStar needs mutable arrays
    this.gridData = grid.map((row) => [...row]);
    this.easystar.setGrid(this.gridData.map((row) => [...row]));
    this.ready = true;
  }

  private isOnGrid(x: number, y: number): boolean {
    return y >= 0 && y < this.gridData.length &&
           x >= 0 && x < (this.gridData[0]?.length ?? 0) &&
           this.gridData[y][x] === 0;
  }

  /** Find nearest walkable tile by searching vertically, then horizontally */
  private findNearestWalkable(p: PathPoint): PathPoint {
    const rx = Math.round(p.x);
    const ry = Math.round(p.y);
    if (this.isOnGrid(rx, ry)) return { x: rx, y: ry };

    for (let d = 1; d <= 10; d++) {
      if (this.isOnGrid(rx, ry - d)) return { x: rx, y: ry - d };
      if (this.isOnGrid(rx, ry + d)) return { x: rx, y: ry + d };
    }
    for (let d = 1; d <= 10; d++) {
      if (this.isOnGrid(rx - d, ry)) return { x: rx - d, y: ry };
      if (this.isOnGrid(rx + d, ry)) return { x: rx + d, y: ry };
    }
    return { x: rx, y: ry }; // fallback
  }

  findPath(from: PathPoint, to: PathPoint): Promise<PathPoint[] | null> {
    if (!this.ready) return Promise.resolve(null);

    const roundedFrom = { x: Math.round(from.x), y: Math.round(from.y) };
    const roundedTo = { x: Math.round(to.x), y: Math.round(to.y) };

    const hallwayFrom = this.findNearestWalkable(roundedFrom);
    const hallwayTo = this.findNearestWalkable(roundedTo);

    return new Promise((resolve) => {
      this.easystar.findPath(hallwayFrom.x, hallwayFrom.y, hallwayTo.x, hallwayTo.y, (path) => {
        if (!path) { resolve(null); return; }

        const hallwayPath = path.map((p) => ({ x: p.x, y: p.y }));
        const result: PathPoint[] = [];

        // Straight-line from original start into hallway
        if (roundedFrom.x !== hallwayFrom.x || roundedFrom.y !== hallwayFrom.y) {
          const entry = straightLine(roundedFrom, hallwayFrom);
          result.push(...entry.slice(0, -1)); // exclude last (it's the first point of hallwayPath)
        }

        result.push(...hallwayPath);

        // Straight-line from hallway into destination
        if (roundedTo.x !== hallwayTo.x || roundedTo.y !== hallwayTo.y) {
          const exit = straightLine(hallwayTo, roundedTo);
          result.push(...exit.slice(1)); // exclude first (it's the last point of hallwayPath)
        }

        resolve(result);
      });
      this.easystar.calculate();
    });
  }
}

/** Generate a tile-by-tile straight line between two integer points */
function straightLine(from: PathPoint, to: PathPoint): PathPoint[] {
  const points: PathPoint[] = [{ x: from.x, y: from.y }];
  let x = from.x;
  let y = from.y;
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);

  while (x !== to.x || y !== to.y) {
    if (x !== to.x) x += dx;
    if (y !== to.y) y += dy;
    points.push({ x, y });
  }
  return points;
}
