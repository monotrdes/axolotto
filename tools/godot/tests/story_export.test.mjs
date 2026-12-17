import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractStory, generate } from '../export_story.mjs';
test('current narrative preserves twelve canonical episodes and guardians', () => {
  const source = readFileSync(new URL('../../../frontend/components/campaign/story.ts', import.meta.url), 'utf8');
  const content = extractStory(source);
  assert.equal(content.episodes.length, 12);
  assert.equal(new Set(content.episodes.map(e => e.id)).size, 12);
  assert.equal(content.episodes[0].guardian.id, 'nube');
  assert.match(content.episodes[11].victory, /Festival Lunar/);
  assert.equal(Object.keys(content.guardians).length, 6);
  assert.deepEqual(content.regions.flatMap(region => region.levels), Array.from({ length: 12 }, (_, i) => i + 1));
  generate(true);
});
test('dynamic expressions never execute during content extraction', () => {
  const source = 'const GUARDIANS = { nube: fetch("https://bad") }; const RAW = [];';
  assert.throws(() => extractStory(source), /Unsupported content expression/);
});
