import assert from 'node:assert/strict';
import test from 'node:test';
import { nameHair } from '../js/studio/hair.js';

test('calls hair colours what people call them', () => {
  const names = {
    black: [[4, 3, 3], [30, 28, 27], [20, 24, 34]],
    'very dark brown, almost black': [[40, 26, 25], [46, 32, 24], [32, 20, 22]],
    'dark brown': [[92, 52, 18], [84, 58, 44]],
    brown: [[128, 90, 62]],
    'light brown': [[176, 138, 100]],
    blonde: [[226, 196, 148]],
    'dark red': [[120, 38, 30]],
    red: [[190, 62, 40]],
    'dark grey': [[90, 90, 92]],
    'silver grey': [[190, 188, 190]],
    pink: [[230, 130, 175]],
    'dark blue': [[30, 50, 110]],
    purple: [[140, 80, 190]],
  };
  for (const [name, colours] of Object.entries(names)) {
    for (const colour of colours) assert.equal(nameHair(colour), name, String(colour));
  }
});
