import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const ts = require(resolve(root, 'frontend/node_modules/typescript/lib/typescript.js'));

function literal(node) {
  if (ts.isStringLiteral(node) || ts.isNumericLiteral(node)) return ts.isNumericLiteral(node) ? Number(node.text) : node.text;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node)) return literal(node.expression);
  if (ts.isObjectLiteralExpression(node)) {
    const result = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) throw new Error('Content requires literal properties');
      result[property.name.text] = literal(property.initializer);
    }
    return result;
  }
  throw new Error(`Unsupported content expression: ${ts.SyntaxKind[node.kind]}`);
}

export function extractStory(source) {
  const ast = ts.createSourceFile('story.ts', source, ts.ScriptTarget.Latest, true);
  const values = {};
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (['GUARDIANS', 'RAW'].includes(declaration.name.text)) values[declaration.name.text] = literal(declaration.initializer);
    }
  }
  if (!values.GUARDIANS || !values.RAW || values.RAW.length !== 12) throw new Error('Expected canonical guardians and twelve episodes');
  const episodes = values.RAW.map((episode, index) => {
    if (!values.GUARDIANS[episode.guardian] || episode.prelude.length !== 2) throw new Error('Invalid guardian/prelude');
    return { ...episode, id: `chapter1-level${index + 1}`, level_id: index + 1, guardian_id: episode.guardian, guardian: values.GUARDIANS[episode.guardian] };
  });
  return {
    schema_version: 1,
    source: 'frontend/components/campaign/story.ts',
    source_sha256: createHash('sha256').update(source).digest('hex'),
    guardians: values.GUARDIANS,
    episodes,
    regions: [
      { name: 'El Manantial', asset_key: 'region-manantial', levels: [1, 2, 3] },
      { name: 'Los Canales', asset_key: 'region-canales', levels: [4, 5, 6] },
      { name: 'Jardín Nocturno', asset_key: 'region-jardin-nocturno', levels: [7, 8, 9] },
      { name: 'Templo Lunar', asset_key: 'region-templo-lunar', levels: [10, 11, 12] },
    ],
  };
}

export function generate(check = false) {
  const data = extractStory(readFileSync(resolve(root, 'frontend/components/campaign/story.ts'), 'utf8'));
  const json = JSON.stringify(data, null, 2) + '\n';
  for (const relative of ['shared/campaign-content/story.json', 'godot-client/data/story.json']) {
    const path = resolve(root, relative);
    if (check) {
      if (readFileSync(path, 'utf8') !== json) throw new Error(`Content drift: ${relative}`);
    } else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, json, 'utf8');
    }
  }
  console.log(`PASS narrative: ${data.episodes.length} episodes, ${Object.keys(data.guardians).length} guardians, four regions${check ? ' (no drift)' : ''}`);
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) generate(process.argv.includes('--check'));
