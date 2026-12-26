import { parseAbi, zeroAddress, type Address, type Hex } from 'viem';
import { HOLDOUT, REHEARSAL, abi, pub } from './chain';
import { has } from './fund';
import runs from './runs.json';

/** Zama's own permission list. Its key holders check it before they open any number. */
export const ACL: Address = REHEARSAL ? '0x50157CFfD6bBFA2DECe204a89ec419c23ef5755D' : '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36';
const aclAbi = parseAbi(['function isAllowedForDecryption(bytes32 handle) view returns (bool)', 'function persistAllowed(bytes32 handle, address account) view returns (bool)']);
const read = (functionName: string, args: readonly unknown[] = []) => pub.readContract({ address: HOLDOUT, abi, functionName, args }) as Promise<any>;
const acl = (functionName: 'isAllowedForDecryption' | 'persistAllowed', args: any) => pub.readContract({ address: ACL, abi: aclAbi, functionName, args } as any) as Promise<boolean>;

export type Lock = { handle: Hex; anyone: boolean; organiser: boolean; people: number; peopleWhoCan: number; ended: boolean };
/** Who may open the amount left in this fund, asked fresh from the chain. */
export async function readLock(id: number): Promise<Lock | null> {
  const a = BigInt(id);
  const [f, handle, people] = await Promise.all([read('getFund', [a]), read('poolOf', [a]) as Promise<Hex>, read('peopleOf', [a]) as Promise<Address[]>]);
  if (f.organiser === zeroAddress || !has(handle)) return null;
  const list = people.slice(0, 100);
  const [anyone, organiser, ...rest] = await Promise.all([acl('isAllowedForDecryption', [handle]), acl('persistAllowed', [handle, f.organiser]), ...list.map((p) => acl('persistAllowed', [handle, p]))]);
  return { handle, anyone, organiser, people: list.length, peopleWhoCan: rest.filter(Boolean).length, ended: f.ended };
}

export type Seen = {
  funds: number; people: number; gifts: number; paydays: number; newest?: number; gift?: number;
  did: Record<'create' | 'join' | 'open' | 'give' | 'hold' | 'vote' | 'payday' | 'collect' | 'strength' | 'end' | 'refund', number | undefined>;
};
/** Payday periods keep counting after a fund ends, so its real paydays soon fall out of the newest twelve.
 *  Our saved receipts only say when to look. What is shown still comes from the contract itself. */
const hints = (id: number, start: number, period: number): number[] => REHEARSAL ? [] : runs.filter((r) => r.fund === id && r.what === 'Payday run').flatMap((r) => {
  const t = Date.parse(r.at.replace(' UTC', 'Z').replace(' ', 'T')) / 1000; // the saved time has no seconds
  const from = Math.floor((t - start) / period) + 1, to = Math.floor((t + 59 - start) / period) + 1;
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
});

/** What has really happened on the live contract, worked out from its own records. Newest 40 funds. */
export async function readSeen(): Promise<Seen> {
  const n = Number(await read('fundCount'));
  const out: Seen = { funds: n, people: 0, gifts: 0, paydays: 0, did: {} as Seen['did'] };
  const everyone = new Set<string>();
  const mark = (k: keyof Seen['did'], id: number) => { out.did[k] ??= id; };
  const rows = await Promise.all(Array.from({ length: Math.min(40, n) }, (_, i) => i + Math.max(1, n - 39)).map(async (id) => {
    const a = BigInt(id);
    const [f, all, votes, proof] = await Promise.all([read('getFund', [a]), read('peopleOf', [a]) as Promise<Address[]>, read('proposalCount', [a]) as Promise<bigint>, read('getProof', [a])]);
    const people = all.slice(0, 40), known = [...new Set([...people, f.organiser as Address])];
    const last = f.fighting || f.ended || f.lockedAt ? Number(await read('round', [a])) : 0;
    const rounds = [...new Set([...Array.from({ length: Math.min(12, last) }, (_, i) => last - i), ...hints(id, Number(f.start), Number(f.period))])].filter((r) => r > 0 && r <= last);
    const [members, given, held, back, pays] = await Promise.all([
      Promise.all(people.map((p) => read('getMember', [a, p]))), Promise.all(known.map((p) => read('givenBy', [a, p]))), Promise.all(known.map((p) => read('heldBy', [a, p]))),
      Promise.all(known.map((p) => read('refunded', [a, p]))), Promise.all(rounds.map((r) => read('getPayday', [a, BigInt(r)]))),
    ]);
    const opened = pays.filter((p) => p.opened);
    // Only somebody who collected is allowed to read that payday's yes or no.
    const got = (await Promise.all(opened.flatMap((p) => people.map((w) => acl('persistAllowed', [p.covered, w]))))).some(Boolean);
    return { id, f, people, members, votes, proof, given, held, back, opened: opened.length, got };
  }));
  for (const r of rows) {
    const joined = r.people.filter((_, i) => r.members[i].firstRound > 0n);
    joined.forEach((p) => everyone.add(p.toLowerCase()));
    mark('create', r.id);
    if (joined.length) mark('join', r.id);
    if (r.f.open) { mark('open', r.id); if (!r.f.ended) out.newest = r.id; }
    const g = r.given.filter(has).length; out.gifts += g; if (g) { mark('give', r.id); if (!r.f.ended) out.gift = r.id; }
    if (r.held.some(has)) mark('hold', r.id);
    if (r.votes > 0n) mark('vote', r.id);
    out.paydays += r.opened; if (r.opened) mark('payday', r.id);
    if (r.got) mark('collect', r.id);
    if (r.proof.recorded) mark('strength', r.id);
    if (r.f.settled) mark('end', r.id);
    if (r.back.some(Boolean)) mark('refund', r.id);
  }
  out.people = everyone.size;
  return out;
}

/** The open challenge is the newest fund the builder started under this exact name, so a copycat fund cannot take its place. */
export const CHALLENGE = 'Crack this fund', BUILDER = '0x112c8885340a82f0db029aa64d86a16cd36380fc';
export const isChallenge = (name: string) => name.trim().toLowerCase() === CHALLENGE.toLowerCase();
export async function findChallenge(): Promise<number | null> {
  const n = Number(await read('fundCount'));
  const ids = Array.from({ length: Math.min(100, n) }, (_, i) => n - i);
  const funds = await Promise.all(ids.map((id) => read('getFund', [BigInt(id)])));
  const i = funds.findIndex((f) => isChallenge(f.name) && f.open && (REHEARSAL || f.organiser.toLowerCase() === BUILDER));
  return i < 0 ? null : ids[i];
}
