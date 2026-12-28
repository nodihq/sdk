export function describeWindow({ frame, state, onTop, bounds }) {
  const { x, y, width, height } = bounds;
  return `${frame} · ${state}${onTop ? ' · on top' : ''} · ${x}, ${y} · ${width} × ${height}`;
}
