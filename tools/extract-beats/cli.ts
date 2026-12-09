// legacy/yoribi.html から packages/scenario/src/beats.generated.ts を作り直す。
// 使い方: npm run extract-beats

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractBeats, renderModule } from './extract-beats.ts';

const root = new URL('../../', import.meta.url);
const source = fileURLToPath(new URL('legacy/yoribi.html', root));
const target = fileURLToPath(new URL('packages/scenario/src/beats.generated.ts', root));

const beats = extractBeats(readFileSync(source, 'utf8'));
writeFileSync(target, renderModule(beats), 'utf8');
console.log(`${beats.length} beats -> ${target}`);
