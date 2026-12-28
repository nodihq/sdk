// Minimal SVG line chart renderer for Device History.
// Draws solid average segments, optional dashed peak segments, and visible dots for single points.

import { CHART_HEIGHT, CHART_WIDTH } from './model.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** @param {readonly [number, number][]} segment */
export function linePath(segment) {
  if (segment.length < 2) return '';
  return 'M' + segment.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
}

/** @param {readonly [number, number][]} segment @param {number} height */
export function areaPath(segment, height = CHART_HEIGHT) {
  if (segment.length < 2) return '';
  const firstX = segment[0][0].toFixed(1);
  const lastX = segment[segment.length - 1][0].toFixed(1);
  return `${linePath(segment)}L${lastX} ${height}L${firstX} ${height}Z`;
}

/** @param {[number, number]} point */
export function pointPath([x, y]) {
  return `M${(x - 0.1).toFixed(2)} ${y.toFixed(1)}L${(x + 0.1).toFixed(2)} ${y.toFixed(1)}`;
}

/**
 * @param {Document} doc
 * @param {string} tag
 * @param {Record<string, string>} attrs
 */
function svgEl(doc, tag, attrs) {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  return el;
}

/**
 * Renders one metric chart into an SVG element without using innerHTML.
 * @param {SVGSVGElement | HTMLElement} svg
 * @param {{
 *   avgSegments: Array<Array<[number, number]>>,
 *   maxSegments: Array<Array<[number, number]>>,
 *   hasPeakDiff: boolean,
 * }} data
 * @param {{ width?: number, height?: number, doc?: Document }} [options]
 */
export function renderMetricChart(svg, data, { width = CHART_WIDTH, height = CHART_HEIGHT, doc } = {}) {
  const d = doc ?? svg.ownerDocument ?? globalThis.document;
  svg.replaceChildren();

  // Midline at 50%.
  const midY = (height / 2).toFixed(1);
  svg.appendChild(svgEl(d, 'line', { class: 'chart-grid', x1: '0', y1: midY, x2: String(width), y2: midY }));

  for (const seg of data.avgSegments) {
    if (seg.length >= 2) {
      svg.appendChild(svgEl(d, 'path', { class: 'chart-area', d: areaPath(seg, height) }));
    }
  }

  if (data.hasPeakDiff) {
    for (const seg of data.maxSegments) {
      if (seg.length >= 2) {
        svg.appendChild(svgEl(d, 'path', { class: 'chart-line--peak', d: linePath(seg) }));
      } else if (seg.length === 1) {
        svg.appendChild(svgEl(d, 'path', { class: 'chart-dot chart-dot--peak', d: pointPath(seg[0]) }));
      }
    }
  }

  for (const seg of data.avgSegments) {
    if (seg.length >= 2) {
      svg.appendChild(svgEl(d, 'path', { class: 'chart-line', d: linePath(seg) }));
    } else if (seg.length === 1) {
      svg.appendChild(svgEl(d, 'path', { class: 'chart-dot', d: pointPath(seg[0]) }));
    }
  }
}
