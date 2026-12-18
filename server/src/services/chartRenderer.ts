import { readFileSync } from "fs";
import * as vega from "vega";
import * as vegaLite from "vega-lite";

/** Render a stored Vega-Lite spec to SVG server-side, so the player never receives a spec. */

/** !important a deny list, not an allow list: keys that execute, fetch, or introduce data we did not supply. */
const DENIED_KEYS = new Set([
  "transform",  // calculate / filter expressions
  "expr",       // expression anywhere a value is accepted
  "signal",
  "signals",
  "params",     // can carry expressions and selections
  "selection",
  "on",         // event streams
  "datasets",   // named data we did not supply
  "url",        // the loader would fetch it, from this server
  "loader",
]);

/** Bound data is named `@something` and resolved from what the caller supplies;
 *  an inline array is static and passes through. */
const DATASET_PREFIX = "@";

export class UnsafeSpecError extends Error {}

/** Walk the spec and refuse anything executable, naming the path. */
export function assertSafeSpec(node: unknown, path = "spec"): void {
  if (Array.isArray(node)) {
    node.forEach((v, i) => assertSafeSpec(v, `${path}[${i}]`));
    return;
  }
  if (!node || typeof node !== "object") return;

  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (DENIED_KEYS.has(key)) {
      throw new UnsafeSpecError(`${path}.${key} is not allowed in a chart shape.`);
    }
    assertSafeSpec(value, `${path}.${key}`);
  }
}

/** !important the only binding mechanism; an unknown name yields no rows rather than throwing. */
function bindDatasets(node: any, datasets: Record<string, unknown[]>): any {
  if (Array.isArray(node)) return node.map((v) => bindDatasets(v, datasets));
  if (!node || typeof node !== "object") return node;

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "values" && typeof value === "string" && value.startsWith(DATASET_PREFIX)) {
      out[key] = datasets[value.slice(1)] ?? [];
      continue;
    }
    out[key] = bindDatasets(value, datasets);
  }
  return out;
}

/** A loader that refuses everything: the second lock behind the `url` deny. */
const refusingLoader = () =>
  ({
    load:   () => Promise.reject(new Error("Chart specs may not load external data.")),
    sanitize: () => Promise.reject(new Error("Chart specs may not load external data.")),
    http:   () => Promise.reject(new Error("Chart specs may not load external data.")),
    file:   () => Promise.reject(new Error("Chart specs may not load external data.")),
  }) as unknown as vega.Loader;

export interface ChartLabels {
  /** The chart's own name, drawn as the title. */
  title?: string | null;
  x?: string | null;
  y?: string | null;
}

/** Name the chart and its axes from the configuration; a shape cannot know what it plots. */
function applyLabels(node: any, labels: ChartLabels): any {
  if (!node || typeof node !== "object") return node;

  const out = { ...node };
  if (!("title" in out) && labels.title) out.title = labels.title;

  // !important keyed on the row field, not the channel: horizontal bar swaps them.
  const titleFor = (enc: any): string | null | undefined =>
    enc?.field === "x" ? labels.x : enc?.field === "y" ? labels.y : null;

  const label = (encoding: any) => {
    const next = { ...encoding };
    for (const channel of ["x", "y"] as const) {
      const enc = next[channel];
      if (!enc || typeof enc !== "object") continue;
      const text = titleFor(enc);
      // Only when we HAVE a name for it, an unbound axis keeps the shape's
      // own choice rather than being blanked.
      if (text) next[channel] = { ...enc, title: text };
    }
    return next;
  };

  if (out.encoding) out.encoding = label(out.encoding);
  if (Array.isArray(out.layer)) {
    out.layer = out.layer.map((l: any) =>
      l && typeof l === "object" && l.encoding ? { ...l, encoding: label(l.encoding) } : l,
    );
  }
  return out;
}

const VALUE_CHANNELS = ["x", "y"] as const;

/** A quantitative x or y bound to a row field; an explicit domain is the shape's own choice and is left alone. */
const fieldAxis = (enc: any): boolean =>
  !!enc && enc.type === "quantitative" && typeof enc.field === "string" && enc.scale?.domain === undefined;

/** An axis whose values are all zero spans 0 to 1, since d3 draws a zero-width domain at the middle of the plot. */
function applyAllZeroFallback(node: any): any {
  if (!node || typeof node !== "object") return node;

  const topRows: unknown[] = Array.isArray(node.data?.values) ? node.data.values : [];
  const parts: { encoding: any; rows: unknown[] }[] = [
    ...(node.encoding ? [{ encoding: node.encoding, rows: topRows }] : []),
    ...(Array.isArray(node.layer) ? node.layer : [])
      .filter((l: any) => l?.encoding)
      .map((l: any) => ({ encoding: l.encoding, rows: Array.isArray(l.data?.values) ? l.data.values : topRows })),
  ];

  // !important layers share one scale per channel, so all-zero is judged across every layer at once.
  const allZero = new Set<string>();
  for (const channel of VALUE_CHANNELS) {
    const values = parts.flatMap(({ encoding, rows }) => {
      const enc = encoding[channel];
      if (!fieldAxis(enc)) return [];
      return rows.map((r: any) => r?.[enc.field]).filter((v) => v != null).map(Number).filter(Number.isFinite);
    });
    if (values.length > 0 && values.every((v) => v === 0)) allZero.add(channel);
  }
  if (allZero.size === 0) return node;

  const widen = (encoding: any) => {
    const next = { ...encoding };
    for (const channel of allZero) {
      const enc = next[channel];
      if (fieldAxis(enc)) next[channel] = { ...enc, scale: { ...(enc.scale ?? {}), domain: [0, 1] } };
    }
    return next;
  };

  const out = { ...node };
  if (out.encoding) out.encoding = widen(out.encoding);
  if (Array.isArray(out.layer)) {
    out.layer = out.layer.map((l: any) => (l?.encoding ? { ...l, encoding: widen(l.encoding) } : l));
  }
  return out;
}

const LEGEND_ORIENTS = ["top", "bottom", "left", "right"] as const;

/** Legends grow from the middle of their side; a shape's own layout for an orient wins. */
function applyCentredLegends(node: any): any {
  const legend = node?.config?.legend ?? {};
  const own = legend.layout ?? {};
  const layout: Record<string, unknown> = {};
  for (const orient of LEGEND_ORIENTS) layout[orient] = { anchor: "middle", ...(own[orient] ?? {}) };
  return { ...node, config: { ...(node?.config ?? {}), legend: { ...legend, layout: { ...own, ...layout } } } };
}

/** How a chart prints its values. `moneyFmt` is the regional money format of the chart's `locale`. */
export type ValueFormat = "plain" | "moneyFmt";

/** A d3-format number locale, the shape Vega's per-view `locale` takes. */
interface NumberLocale {
  decimal:   string;
  thousands: string;
  grouping:  number[];
  currency:  [string, string];
}

/** d3-format's own locale file for a region. */
const d3Locale = (locale: string): NumberLocale =>
  JSON.parse(readFileSync(require.resolve(`d3-format/locale/${locale}`), "utf8"));

/** The regions a money chart may use. d3-format ships en-US and en-GB; it has no id-ID, so that one is written here. */
export const MONEY_LOCALES = [
  { locale: "en-US", label: "United States ($)",  number: () => d3Locale("en-US") },
  { locale: "en-GB", label: "United Kingdom (£)", number: () => d3Locale("en-GB") },
  {
    locale: "id-ID", label: "Indonesia (Rp)",
    number: (): NumberLocale => ({ decimal: ",", thousands: ".", grouping: [3], currency: ["Rp", ""] }),
  },
] as const;

export type MoneyLocale = (typeof MONEY_LOCALES)[number]["locale"];

export const DEFAULT_MONEY_LOCALE: MoneyLocale = "en-US";

/** The region's d3 number locale; an unknown region falls to the default, never throws. */
const numberLocaleFor = (locale: MoneyLocale): NumberLocale =>
  (MONEY_LOCALES.find((m) => m.locale === locale) ?? MONEY_LOCALES[0]).number();

/** The shapes' value-label format, the only one `moneyFmt` replaces; a ratio's `.1%` is left alone. */
const VALUE_FORMAT = ",.2~f";

/** Value labels and quantitative axes in money: d3's `$` prints the view locale's currency. */
function applyMoney(node: any): any {
  const walk = (n: any): any => {
    if (Array.isArray(n)) return n.map(walk);
    if (!n || typeof n !== "object") return n;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(n)) {
      out[key] = key === "format" && value === VALUE_FORMAT ? "$,.2f" : walk(value);
    }
    return out;
  };
  const out = walk(node);
  out.config = {
    ...(out.config ?? {}),
    axisQuantitative: { ...(out.config?.axisQuantitative ?? {}), format: "$,.2~f" },
  };
  return out;
}

export interface RenderChartArgs {
  /** The stored shape, parsed. */
  spec: unknown;
  /** `@name` → rows. */
  datasets?: Record<string, unknown[]>;
  /** The chart's name and what its axes are bound to. */
  labels?: ChartLabels;
  /** The chart's own choice; the shape does not know what it plots. */
  valueFormat?: ValueFormat;
  /** The region a `moneyFmt` chart prints in. */
  locale?: MoneyLocale;
}

/** Spec + rows to SVG. Throws `UnsafeSpecError` for executable surface. */
export async function renderChartToSvg({
  spec,
  datasets = {},
  labels,
  valueFormat = "plain",
  locale = DEFAULT_MONEY_LOCALE,
}: RenderChartArgs): Promise<string> {
  assertSafeSpec(spec);

  // Labels and formats are our own strings, applied after the safety check.
  const labelled = applyLabels(applyCentredLegends(applyAllZeroFallback(bindDatasets(spec, datasets))), labels ?? {});
  const money = valueFormat === "moneyFmt";
  const bound = money ? applyMoney(labelled) : labelled;

  // Vega-Lite to Vega, then `renderer: "none"` + `toSVG`. No DOM, no canvas.
  const compiled = vegaLite.compile(bound as any).spec;

  const view = new vega.View(vega.parse(compiled), {
    renderer: "none",
    loader: refusingLoader(),
    // Vega logs scale and encoding warnings to stderr otherwise, once per
    // chart per team per round.
    logLevel: vega.Error,
    // !important per view, never the global `vega.formatLocale`, which would leak between concurrent renders.
    ...(money ? { locale: { number: numberLocaleFor(locale) } } : {}),
  } as vega.ViewOptions);

  try {
    return await view.toSVG();
  } finally {
    // Views hold timers and dataflow state. Not finalising leaks them for every
    // chart rendered, and a debrief renders many.
    view.finalize();
  }
}
