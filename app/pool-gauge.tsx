import { GAUGE_WHOLE } from './pool-gauge-scale.ts';

/**
 * The pool gauge: a tank with an open top. It is as wide as the shares in all,
 * and its water stands as high as one share is worth. Each saver's shares are
 * one column of the water. A reward lifts the water and changes no width.
 *
 * It only draws what it is handed, in thousandths (`pool-gauge-scale.ts`), and
 * it is for the eye only (`aria-hidden`): whoever draws a tank writes its
 * numbers in words beside it.
 *
 * Every shape is a rectangle or a line placed by its own attributes, so no
 * style is worked out while the page draws. The drawing stretches to the
 * tank's box, which is why it holds no words and no round shape. The colours,
 * the tank's walls and the way the water moves are in `globals.css`
 * (`.pool-gauge`).
 */

/**
 * One column of water: whose it is (which colour mark it takes) and its width
 * in thousandths of the tank. `one` and `two` are savers; `yours` is the
 * connected wallet's own part, the only column drawn in the second mark's blue.
 */
export type GaugePart = { readonly mark: 'one' | 'two' | 'yours'; readonly width: number };

/** How thick the water's surface line is, in thousandths of the tank's height. */
const SURFACE = 10;

/** How wide the gap between two columns is, in thousandths of the tank's width. */
const GAP = 6;

function inTank(thousandths: number): number {
  return Math.min(GAUGE_WHOLE, Math.max(0, Math.round(thousandths)));
}

export function PoolGauge(props: {
  /** How high the water stands, in thousandths of the tank's height. */
  readonly level: number;
  /** Where 1 test XLM a share stands, in thousandths of the height: the dashed line. 0 draws no line (a tank that shows no pool yet). */
  readonly start: number;
  /** The columns of water from the left. None means a tank with no water. */
  readonly parts: readonly GaugePart[];
  /** Draws the water above the dashed line lighter: what a reward added. */
  readonly reward?: boolean;
}) {
  const level = inTank(props.level);
  const start = inTank(props.start);
  // The drawing counts from the top, as every drawing does: the floor is at 1000.
  const surfaceAt = GAUGE_WHOLE - level;
  const startAt = GAUGE_WHOLE - start;

  let filledTo = 0;
  const columns = props.parts
    .filter((part) => part.width > 0)
    .map((part) => {
      const column = { mark: part.mark, from: filledTo, width: inTank(part.width) };
      filledTo = Math.min(GAUGE_WHOLE, filledTo + column.width);
      return column;
    });
  // How far along the dashed line the water covers it: there the line is drawn in the light colour.
  const coveredTo = level >= start ? filledTo : 0;
  // A tank with nothing to measure has no line: at 0 it would lie on the tank's floor.
  const hasStart = start > 0;

  return (
    <div aria-hidden="true" className="pool-gauge">
      <svg className="pool-gauge-water" focusable="false" preserveAspectRatio="none" viewBox={`0 0 ${GAUGE_WHOLE} ${GAUGE_WHOLE}`}>
        <g className="pool-gauge-rise">
          {columns.map((column) => (
            <rect className="pool-gauge-part" data-part={column.mark} height={level} key={column.mark} width={column.width} x={column.from} y={surfaceAt} />
          ))}
          {columns.slice(1).map((column) => (
            <rect className="pool-gauge-gap" height={level} key={column.mark} width={GAP} x={column.from - GAP / 2} y={surfaceAt} />
          ))}
          {props.reward === true && level > start ? (
            <rect className="pool-gauge-reward" height={level - start} width={filledTo} x={0} y={surfaceAt} />
          ) : null}
          {columns.length > 0 ? <rect className="pool-gauge-surface" height={SURFACE} width={filledTo} x={0} y={surfaceAt} /> : null}
        </g>
        {hasStart && coveredTo > 0 ? <line className="pool-gauge-start" data-over="water" x1={0} x2={coveredTo} y1={startAt} y2={startAt} /> : null}
        {hasStart && coveredTo < GAUGE_WHOLE ? <line className="pool-gauge-start" data-over="air" x1={coveredTo} x2={GAUGE_WHOLE} y1={startAt} y2={startAt} /> : null}
      </svg>
    </div>
  );
}
