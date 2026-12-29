import { useLayoutEffect, useRef, useState } from 'react';
import { CHART_INK } from './chartTheme';
import { EmptyPlot } from './PixelBarChart';

/**
 * Voice of Customer — one COLUMN per spec, on a shared vertical 0..1 axis.
 *
 * One straight WEIGHT LINE crosses the columns (how much the market cares), and
 * each column carries one BUBBLE PER TEAM (what that team actually captured,
 * weighted) — above the line is over-capture, below is under.
 *
 * Pivoted from rows to columns on 2026-10-09 (owner's call). This used to be
 * horizontal on the argument that spec names "read flat on the left and would
 * need rotating on an x-axis" — which is a real problem, not a reason to stay:
 * the labels now tilt only when the widest will not fit its column.
 *
 * ── THE TWO KINDS OF NUMBER ON THIS AXIS ────────────────────────────────────
 * Both are 0..1 but they do NOT mean the same thing, and the legend has to say
 * so or the chart implies they are comparable:
 *
 *   weight  — `direction × scale`, the operator's authored VoC weight against
 *             the catalogue-wide top driver. For `selling_price`, which carries
 *             direction 0, the caller substitutes `priceSensitivity().weight` —
 *             see fieldConfig.ts, the ONE definition of that number.
 *   bubble  — `(captured / attainable) × weight`. Same units as the weight, so
 *             the gap to the line is readable; NOT "more is simply more".
 *             `selling_price` is reversed: a lower price sits higher.
 *
 * The caller does both conversions. This component places numbers; it does not
 * decide what they mean. See services/debriefSeries.ts on the server, which
 * deliberately ships raw bounds rather than normalising.
 */

export interface VocRow {
  /** Stable identity — the field id, never the array position. */
  id:     string;
  label:  string;
  /** What the market pays for this spec at its optimum, 0..1. The weight LINE
   *  is drawn between the first and last of these, so `rows` must arrive
   *  sorted descending. `null` for a spec with no weight to show. */
  weight: number | null;
  /**
   * teamId → that team's WEIGHTED VALUE for this spec, on the same 0..1 scale
   * as `weight`.
   *
   * ⚠ NOT an investment position. It was `(value − min) / (max − min)` — how
   * far up the range the team spent — which shares an axis with the weight
   * without being comparable to it. A bubble now sits above or below the line
   * by exactly the amount the team over- or under-captured.
   */
  dots:   Array<{ teamId: string; label: string; color: string; value: number }>;
}

interface Props {
  rows:    VocRow[];
  height?: number;
  /** Column pitch. The plot grows WIDE with the spec count rather than
   *  compressing — the same rule the row pitch used to serve. */
  colW?:   number;
  /** Drawn thicker with a ring, so a player finds themselves at a glance. */
  youId?:  string | null;
}

const PAD = { top: 16, right: 16, left: 44 };

const TILT_DEG = 45;

export function PixelVocPlot({ rows, height = 300, colW = 86, youId = null }: Props) {
  // !important measured, not estimated: `chart-label` is a fluid pixel face, so a per-glyph constant misjudges it.
  const labelRefs = useRef<(SVGTextElement | null)[]>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [widestLabel, setWidestLabel] = useState(0);
  useLayoutEffect(() => {
    let live = true;
    const measure = () => {
      if (!live) return;
      setWidestLabel(Math.max(0, ...labelRefs.current.map((t) => t?.getComputedTextLength() ?? 0)));
    };
    measure();
    // !important a hidden plot measures 0, so re-measure when it is shown, resized, or the pixel font lands.
    const observer = new ResizeObserver(measure);
    if (svgRef.current) observer.observe(svgRef.current);
    window.addEventListener('resize', measure);
    void document.fonts?.ready.then(measure);
    return () => {
      live = false;
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [rows]);

  if (rows.length === 0) return <EmptyPlot width={360} height={120} />;

  // Flat when the longest fits its column; otherwise tilted, with a gutter as deep as the tilted text.
  const tilt = widestLabel > colW - 8;
  const padBottom = tilt ? Math.ceil(widestLabel * Math.sin((TILT_DEG * Math.PI) / 180)) + 20 : 24;
  // The first tilted label reaches left of its column; the gutter widens so it is not clipped.
  const padLeft = tilt
    ? Math.max(PAD.left, Math.ceil(widestLabel * Math.cos((TILT_DEG * Math.PI) / 180) - colW / 2) + 8)
    : PAD.left;

  const width = padLeft + rows.length * colW + PAD.right;
  const plotH = height - PAD.top - padBottom;
  const y = (v: number) => PAD.top + plotH - Math.max(0, Math.min(1, v)) * plotH;

  // The two ends of the weight line. `rows` arrives sorted descending, so these
  // are the heaviest and lightest spec. A row with no weight cannot anchor it.
  const weighted = rows.map((r) => r.weight).filter((w): w is number => w != null && Number.isFinite(w));
  const first = weighted[0] ?? null;
  const last = weighted[weighted.length - 1] ?? null;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      // NOT "none": it stretches the viewBox to the container and squashes the
      // label glyphs. Uniform scaling only.
      preserveAspectRatio="xMidYMid meet"
      className="block w-full max-w-full h-auto"
      style={{ maxWidth: width }}
      role="img"
    >
      <rect x={0} y={0} width={width} height={height} fill={CHART_INK.paper}
            stroke={CHART_INK.frame} strokeWidth={2} />

      {/* NO NUMBERS ON THE Y AXIS (2026-10-19). The axis carries a comparison,
          not a reading: a bubble's height against the weight line is the whole
          message, and a 0.00–1.00 ladder beside it invited arithmetic on a
          normalised share nobody needs to quote. The gridlines stay as a
          straightedge for the eye. */}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => (
        <line key={t} x1={padLeft} y1={y(t)} x2={width - PAD.right} y2={y(t)}
              stroke={CHART_INK.grid} strokeDasharray="2 3" />
      ))}

      {/* THE WEIGHT LINE — one straight segment from the heaviest spec to the
          lightest. The columns are sorted descending by weight, so it falls
          left to right and every bubble reads as above or below what the market
          asked for. Deliberately NOT a polyline through each weight: the specs
          are categories, not a series, so joining them would imply a slope
          between neighbours that does not exist. */}
      {first != null && last != null && (
        <line
          x1={padLeft + colW / 2}
          y1={y(first)}
          x2={padLeft + (rows.length - 1) * colW + colW / 2}
          y2={y(last)}
          stroke={CHART_INK.frame}
          strokeWidth={2}
        />
      )}

      {rows.map((r, i) => {
        const cx = padLeft + i * colW + colW / 2;
        // Tilted labels hang from the top of the gutter, ending at their column.
        const labelY = tilt ? PAD.top + plotH + 14 : height - 8;
        return (
          <g key={r.id}>
            <text
              ref={(el) => { labelRefs.current[i] = el; }}
              x={cx}
              y={labelY}
              textAnchor={tilt ? 'end' : 'middle'}
              transform={tilt ? `rotate(-${TILT_DEG} ${cx} ${labelY})` : undefined}
              className="chart-label"
              fill={CHART_INK.label}
            >
              {r.label}
            </text>

            <line x1={cx} y1={PAD.top} x2={cx} y2={PAD.top + plotH}
                  stroke={CHART_INK.grid} strokeWidth={2} />

            {/* The per-column weight TICK was here. The weight line above
                carries it now — a tick on every column drew the same quantity
                twice and competed with the bubbles for the same pixels. */}

            {/* BUBBLES IN PixelBubbleChart's FORMAT — translucent fill, paper
                ring, team initials inside. Overlapping dots are the normal case
                here (several teams land near the same weight), and an opaque
                disc hid whoever was drawn first. The initials also carry the
                identity when two teams share a wrapped palette colour. */}
            {/* SVG paints in order, so the larger "you" bubble goes first and the smaller ones sit on top. */}
            {[...r.dots]
              .sort((a, b) => Number(b.teamId === youId) - Number(a.teamId === youId))
              .map((d) => {
              const you = d.teamId === youId;
              return (
                <g key={d.teamId}>
                  <circle
                    cx={cx}
                    cy={y(d.value)}
                    r={you ? 13 : 11}
                    fill={d.color}
                    fillOpacity={0.7}
                    stroke={you ? CHART_INK.frame : CHART_INK.paper}
                    strokeWidth={you ? 2.5 : 1.5}
                  />
                  <text
                    x={cx}
                    y={y(d.value) + 3}
                    textAnchor="middle"
                    className="chart-label"
                    fill={CHART_INK.paper}
                  >
                    {d.label.slice(0, 2).toUpperCase()}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
