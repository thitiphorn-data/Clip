import assert from 'node:assert/strict';
import test from 'node:test';
import { HAIRS, MOVES, POSES } from '../js/ai/prompts.js';
import { figure } from '../js/figures.js';

// Just enough of a page to get the drawing back as text.
globalThis.document = { createElement: () => ({ set innerHTML(text) { this.content = { firstChild: text }; } }) };

test('every pose, hairstyle and movement on offer has its own drawing', () => {
  for (const [kind, options] of Object.entries({ pose: POSES, hair: HAIRS, move: MOVES })) {
    const ids = options.map(({ id }) => id).filter((id) => id !== 'keep');
    const drawings = ids.map((id) => figure(kind, id));
    drawings.forEach((drawing, i) => {
      assert.ok(drawing, `${kind} "${ids[i]}" has no drawing in js/figures.js`);
      assert.doesNotMatch(drawing, /NaN|undefined/, `${kind} "${ids[i]}"`);
    });
    assert.equal(new Set(drawings).size, ids.length, `two of the same ${kind}`);
  }
  assert.equal(figure('pose', 'keep'), null);
});
