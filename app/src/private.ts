import type { Address, EIP1193Provider, Hex } from 'viem';
import { HOLDOUT, REHEARSAL, TOKEN, chain, pub, walletFor } from './chain';
import type { ZamaSDK } from '@zama-fhe/sdk';

// Zama's tools are big, so they load only once somebody connects a wallet.
let sdk: ZamaSDK | undefined;
let owner = '';

export async function openZama(provider: EIP1193Provider, account: Address): Promise<ZamaSDK> {
  if (sdk && owner === account) return sdk;
  sdk?.terminate();
  const [{ ZamaSDK, cleartext }, { createConfig }, { bscTestnet, hardhat }, { web }] = await Promise.all([
    import('@zama-fhe/sdk'), import('@zama-fhe/sdk/viem'), import('@zama-fhe/sdk/chains'), import('@zama-fhe/sdk/web'),
  ]);
  const { default: EncryptWorker } = await import('@zama-fhe/sdk/encrypt.worker.js?worker');
  // Hardhat's pretend Zama signs with its own gateway, not the one in the preset.
  const net = REHEARSAL
    ? { ...hardhat, gatewayChainId: 100733346448153, verifyingContractAddressDecryption: '0xEaaA2FC6BC259dF015Aa7Dc8e59e0B67df622721' as const, verifyingContractAddressInputVerification: '0x6189F6c0c3E40B4a3c72ec86262295D78d845297' as const }
    : { ...bscTestnet, network: 'https://bsc-testnet-rpc.publicnode.com' };
  sdk = new ZamaSDK(createConfig({
    chains: [net],
    publicClient: pub as any,
    walletClient: walletFor(provider, account) as any,
    ethereum: provider,
    relayers: { [net.id]: REHEARSAL ? cleartext() : web({ offloadWorker: () => new EncryptWorker() }) } as any,
  }));
  owner = account;
  return sdk;
}

export const lock = async (z: ZamaSDK, value: bigint, type: 'euint64' | 'euint8', contractAddress: Address, userAddress: Address) => {
  const { encryptedValues, inputProof } = await z.encrypt({ values: [{ value, type }] as any, contractAddress, userAddress });
  return [encryptedValues[0] as Hex, inputProof] as const;
};

/** One signature covers both contracts, for a month. */
export const allowReading = (z: ZamaSDK) => z.permits.grantPermit([TOKEN, HOLDOUT]);
export const mayRead = (z: ZamaSDK) => z.permits.hasPermit([TOKEN, HOLDOUT]);

/** The network needs a few seconds before a brand new number can be opened, so a miss is tried again. */
export async function patiently<T>(f: () => Promise<T>, tries = REHEARSAL ? 1 : 6): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await f(); } catch (e: any) {
      if (i >= tries || e?.code === 4001 || /reject|denied/i.test(String(e?.message))) throw e;
      await new Promise((r) => setTimeout(r, 2500 * i));
    }
  }
}
export { chain };
