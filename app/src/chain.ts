import { createPublicClient, createWalletClient, custom, fallback, http, parseAbi, type Address, type EIP1193Provider, type Hex } from 'viem';
import { bscTestnet, hardhat } from 'viem/chains';
import holdoutAbi from './holdout.abi.json';
import live from './live.json';

const env = import.meta.env;
export const REHEARSAL = env.VITE_REHEARSAL === '1';
export const chain = REHEARSAL ? hardhat : bscTestnet;

export const HOLDOUT = (REHEARSAL ? env.VITE_HOLDOUT : live.holdout) as Address;
export const DOLLARS = (REHEARSAL ? env.VITE_DOLLARS : live.dollars) as Address; // plain test dollars, free to mint
export const TOKEN = (REHEARSAL ? env.VITE_TOKEN : live.token) as Address; // the confidential version
export const EXPLORER = 'https://testnet.bscscan.com';

export const abi: any = holdoutAbi;
export const dollarsAbi = parseAbi([
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address who) view returns (uint256)',
]);
export const tokenAbi = parseAbi([
  'function wrap(address to, uint256 amount) returns (bytes32)',
  'function confidentialBalanceOf(address who) view returns (bytes32)',
  'function confidentialTransferAndCall(address to, bytes32 encryptedAmount, bytes inputProof, bytes data) returns (bytes32)',
]);

// Reads never go through the wallet: some phone wallets answer slowly, or not at all, on test networks.
const RPCS = ['https://bsc-testnet-rpc.publicnode.com', 'https://bsc-testnet-dataseed.bnbchain.org', 'https://bsc-testnet.bnbchain.org'];
export const pub = createPublicClient({
  chain,
  batch: REHEARSAL ? undefined : { multicall: { wait: 16 } },
  pollingInterval: 1200,
  transport: REHEARSAL ? http('http://127.0.0.1:8545') : fallback(RPCS.map((u) => http(u, { timeout: 9000, retryCount: 1 }))),
});

export type Wallet = { name: string; icon?: string; provider: EIP1193Provider };

/** Wallets in this browser: the ones that introduce themselves, plus the old single slot. */
export async function findWallets(): Promise<Wallet[]> {
  const found: Wallet[] = [];
  const hear = (e: any) => { const { info, provider } = e.detail; if (!found.some((w) => w.provider === provider)) found.push({ name: info.name, icon: info.icon, provider }); };
  addEventListener('eip6963:announceProvider', hear);
  dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((r) => setTimeout(r, 250));
  removeEventListener('eip6963:announceProvider', hear);
  const old = (window as any).ethereum;
  if (!found.length && old) found.push({ name: 'Your wallet', provider: old });
  return found;
}

const hexChain = `0x${chain.id.toString(16)}`;
export async function useTestnet(p: EIP1193Provider) {
  const now = await p.request({ method: 'eth_chainId' });
  if (Number(now) === chain.id) return;
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexChain }] } as any);
  } catch (e: any) {
    if (e?.code === 4001) throw e;
    await p.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId: hexChain, chainName: 'BNB Smart Chain Testnet', nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 }, rpcUrls: RPCS, blockExplorerUrls: [EXPLORER] }],
    } as any);
  }
}

export const walletFor = (provider: EIP1193Provider, account: Address) => createWalletClient({ account, chain, transport: custom(provider) });

export type Write = { address: Address; abi: any; functionName: string; args: readonly unknown[] };

/** Rehearse the call, then hand the wallet a finished transaction with gas and price filled in. */
export async function send(provider: EIP1193Provider, account: Address, w: Write): Promise<Hex> {
  await useTestnet(provider);
  const [gas, gasPrice] = await Promise.all([pub.estimateContractGas({ ...w, account } as any), pub.getGasPrice()]);
  const hash = await walletFor(provider, account).writeContract({ ...w, account, chain, gas: (gas * 125n) / 100n, gasPrice } as any);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== 'success') throw new Error('REVERTED');
  return hash;
}
