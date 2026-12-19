/**
 * Führt alle tools/test-*.mjs nacheinander aus (npm test).
 * Exit-Code 1, sobald eine Datei fehlschlägt.
 */
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('.', import.meta.url));
const files = readdirSync(dir).filter((f) => /^test-.*\.mjs$/.test(f)).sort();
/** @type {string[]} */
const failed = [];

for (const file of files) {
  console.log(`\n▶ ${file}`);
  const result = spawnSync(process.execPath, [dir + file], { stdio: 'inherit' });
  if (result.status !== 0) failed.push(file);
}

console.log(`\n${'='.repeat(40)}`);
if (failed.length === 0) {
  console.log(`Alle ${files.length} Testdateien bestanden.`);
} else {
  console.log(`Fehlgeschlagen: ${failed.join(', ')}`);
  process.exitCode = 1;
}
