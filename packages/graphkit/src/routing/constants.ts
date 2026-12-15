// Routing tuning. Every value is the prototype's (reference/prototype-v5.html); the builder may tune them,
// and the tests read these names rather than the literals.

/** A sample closer than this to a box that is not one of the edge's ends is blocked (PRD §5.2). */
export const OBSTACLE_MARGIN = 8
/**
 * A sample deeper than this inside one of the edge's own end boxes is blocked (PRD §5.2) (a hexagon end, after
 * spreading: its outline, PRD §8 M2).
 */
export const END_INSET = 4

/** Diagonal placement: vertical sides only when the vertical gap exceeds this… */
export const VERTICAL_GAP_MIN = 16
/** …and is at least this fraction of the horizontal gap. */
export const VERTICAL_DOMINANCE = 0.5
/** Two boxes are in one column when their horizontal gap is under this, overlap included. */
export const SAME_COLUMN_GAP = 24

/** Samples taken along a curve when deciding whether it is blocked. */
export const CURVE_SAMPLES = 32
/** The drawn check (after spreading) samples each segment at most this far apart: the obstacle margin (G11). */
export const DRAWN_SAMPLE_SPACING = OBSTACLE_MARGIN
/**
 * Cap on the drawn check's samples per segment, so a finite but huge coordinate cannot stall the pass (G11). A segment
 * longer than this allows (a line over 32768 px, a cubic control leg over ~10923 px) is sampled more sparsely.
 */
export const DRAWN_SAMPLES_MAX = 4096
/** Control-point distance: this fraction of the endpoint distance, clamped to [CONTROL_MIN, CONTROL_MAX]. */
export const CONTROL_FACTOR = 0.4
export const CONTROL_MIN = 36
export const CONTROL_MAX = 160

/** A lane's vertical leg sits this far beyond its band extent before nesting or pushing. */
export const LANE_BASE_OFFSET = 40
/** A box in the band widens the extent only when it starts within this distance of the end boxes' outer edge. */
export const LANE_BAND_REACH = 40
/** Minimum distance between the vertical legs of two overlapping lanes on one side. */
export const LANE_SPACING = 28
/** Corner radius of a lane, capped at half its vertical length. */
export const LANE_CORNER_RADIUS = 26

/** How far a self-loop's control points reach out of the box. */
export const SELF_LOOP_REACH = 46
/**
 * A self-loop's endpoints sit this far from its corner (G9). Further out the loop cuts into its box: story 2.2 QA P3
 * found none inside up to 42 px on a 248x84 box, and cuts from 62 px.
 */
export const SELF_LOOP_CORNER_OFFSET = 16
/** Label position of a self-loop, as a fraction of SELF_LOOP_REACH. */
export const SELF_LOOP_LABEL = 0.6

/** Endpoints on one side are spread over the side minus this fraction at each end… */
export const SPREAD_INSET = 0.25
/** …or this one, when the side carries more than SPREAD_WIDE_ABOVE endpoints. */
export const SPREAD_INSET_WIDE = 0.1
export const SPREAD_WIDE_ABOVE = 4
