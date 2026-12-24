// Writes docs/deploy.html: a page that puts Holdout on BNB's test network from a phone wallet.
// The page never sees a key. It hands the wallet one transaction and the owner approves it there.
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeAbiParameters, keccak256 } from 'viem';

const TOKEN = '0xbD875FBC6048461f703691793049Da082CeF9e78'; // Zama's cUSDCMock on BSC testnet
const MIN_PERIOD = 60, MIN_NOTICE = 120; // seconds, so judges can try a whole fight in minutes
const { bytecode } = JSON.parse(readFileSync('artifacts/contracts/Holdout.sol/Holdout.json', 'utf8'));
const data = bytecode + encodeAbiParameters(
  [{ type: 'address' }, { type: 'uint32' }, { type: 'uint32' }], [TOKEN, MIN_PERIOD, MIN_NOTICE]).slice(2);
const page = readFileSync('scripts/deploy.template.html', 'utf8')
  .replace('__DATA__', data).replace('__GAS__', '6100000').replace('__TOKEN__', TOKEN.toLowerCase());
writeFileSync('docs/deploy.html', page);
console.log('docs/deploy.html', page.length, 'bytes. Contract data hash', keccak256(data));
