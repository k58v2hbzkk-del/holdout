// Writes app/public/source.json: the exact compiler input behind the live contract, so a code checker can rebuild it.
// It refuses to write anything unless that build matches the bytes the deploy page sends.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const dir = 'artifacts/build-info/', page = readFileSync('docs/deploy.html', 'utf8'), name = 'project/contracts/Holdout.sol';
for (const f of readdirSync(dir).filter((x) => x.endsWith('.json') && !x.endsWith('.output.json'))) {
  const info = JSON.parse(readFileSync(dir + f, 'utf8')), out = JSON.parse(readFileSync(dir + f.replace('.json', '.output.json'), 'utf8'));
  const code = out.output.contracts?.[name]?.Holdout?.evm.bytecode.object;
  if (!code || !page.includes(code)) continue;
  const source = info.input.sources[name].content;
  if (source !== readFileSync('contracts/Holdout.sol', 'utf8')) throw new Error('contracts/Holdout.sol changed since the live build');
  writeFileSync('app/public/source.json', JSON.stringify({ stdJsonInput: info.input, compilerVersion: info.solcLongVersion, contractIdentifier: `${name}:Holdout` }));
  console.log('Matches the live contract. Wrote app/public/source.json');
  process.exit(0);
}
throw new Error('No build here matches the live contract');
