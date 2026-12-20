import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Regression guard for React error #310 ("Rendered more hooks than
// during the previous render") on a cold guest storefront load: the
// loading/unavailable early returns in CustomerStorefront must come
// after every hook call, otherwise the hook count changes when the
// store finishes resolving and the page crashes to the error card.
test('CustomerStorefront calls no hooks after its early returns', () => {
  const source = readFileSync(
    new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url),
    'utf8'
  );
  const lines = source.split('\n');
  const firstEarlyReturn = lines.findIndex((line) =>
    /^\s{2}if \((resolvingSlug|!store)/.test(line)
  );
  assert.ok(firstEarlyReturn > 0, 'early returns not found; update this guard');

  const hookPattern =
    /\buse(State|Effect|Memo|Callback|Ref|Context|Platform|Theme|Toast)\s*\(/;
  const offenders = lines
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(({ line, number }) => number > firstEarlyReturn + 1 && hookPattern.test(line));

  assert.deepEqual(
    offenders,
    [],
    `hooks after early return (React #310 risk): ${JSON.stringify(offenders)}`
  );
});
