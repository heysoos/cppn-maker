import { test, expect } from 'vitest';
import { OPS } from './optable';
import { paletteRows } from './palette';

const VARS = ['x', 'y', 'r', 'a'];

test('the formula palette has every smooth and discrete op once, in its own column', () => {
  const rows = paletteRows(VARS);
  const smooth = rows.flatMap((r) => r.smooth ?? []);
  const discrete = rows.map((r) => r.discrete).filter(Boolean);
  expect([...smooth].sort()).toEqual(OPS.filter((o) => o.group === 'smooth').map((o) => o.name).sort());
  expect([...discrete].sort()).toEqual(OPS.filter((o) => o.group === 'discrete').map((o) => o.name).sort());
  expect(rows.map((r) => r.input).filter(Boolean)).toEqual(VARS);
});

test('the palette rows pair related ops and are as tall as the longest column', () => {
  const rows = paletteRows(VARS);
  expect(rows).toHaveLength(7);
  expect(rows[0]).toEqual({ input: 'x', smooth: ['sin', 'cos'], discrete: 'mod' });
  expect(rows[6]).toEqual({ input: undefined, smooth: ['mix', 'smoothstep'], discrete: undefined });
});
