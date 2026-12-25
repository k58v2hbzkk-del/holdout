// Puts Holdout and pretend dollars on a chain on this computer, so the app can be tried end to end.
//   1) npx hardhat node      2) npx hardhat run scripts/rehearse.ts --network localhost      3) cd app && npm run dev
import { writeFileSync } from 'node:fs';
import { network } from 'hardhat';

const { viem } = (await network.create()) as any;
const dollars = await viem.deployContract('PlayDollars');
const token = await viem.deployContract('PlayWrapper', [dollars.address]);
const holdout = await viem.deployContract('Holdout', [token.address, 60, 120]);
writeFileSync(new URL('../app/.env.rehearsal', import.meta.url),
  `VITE_REHEARSAL=1\nVITE_HOLDOUT=${holdout.address}\nVITE_DOLLARS=${dollars.address}\nVITE_TOKEN=${token.address}\n`);
console.log('Holdout', holdout.address);
