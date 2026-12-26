import { zeroAddress, type Address, type Hex } from 'viem';
import { HOLDOUT, TOKEN, abi, pub, tokenAbi } from './chain';

export const KIND = { Invite: 0, Remove: 1, Start: 2, Stop: 3, End: 4 } as const;
export const KEEP = 4; // paydays an invitation, a vote and uncollected pay last
const NONE = `0x${'0'.repeat(64)}`;
export const has = (h?: string): h is Hex => !!h && h !== NONE;

export type Person = { who: Address; joined: boolean; left: boolean; votes: boolean; founder: boolean; late: boolean; from: number };
export type Vote = { id: number; kind: number; who: Address[]; yes: number; proposer: Address; open: boolean; done: boolean; mine: boolean };
export type Pay = { round: number; heads: number; opened: boolean; swept: boolean; covered: Hex; mine: boolean; due: boolean };
export type Fund = Awaited<ReturnType<typeof readFund>> & {};

const read = (functionName: string, args: readonly unknown[] = []) => pub.readContract({ address: HOLDOUT, abi, functionName, args }) as Promise<any>;

/** The latest block's clock, so a phone with the wrong time still shows the right countdown. */
export async function chainClock() {
  const b = await pub.getBlock();
  return Number(b.timestamp) - Date.now() / 1000;
}

export async function readFund(id: bigint, me?: Address) {
  const f = await read('getFund', [id]);
  if (f.organiser === zeroAddress) return null;
  const [round, voters, locked, people, votesMade, proof]: [bigint, number, boolean, Address[], bigint, any] = await Promise.all([
    read('round', [id]), read('votersNow', [id]), read('isLocked', [id]), read('peopleOf', [id]), read('proposalCount', [id]), read('getProof', [id]),
  ]);
  const r = Number(round);
  const lastVotes = Array.from({ length: Math.min(60, Number(votesMade)) }, (_, i) => Number(votesMade) - i);
  const lastPays = Array.from({ length: Math.min(6, r) }, (_, i) => r - i);
  const who = me ?? zeroAddress;
  const [members, votes, pays, given, held, refunded] = await Promise.all([
    Promise.all(people.slice(0, 200).map((p) => read('getMember', [id, p]))),
    Promise.all(lastVotes.map(async (n): Promise<Vote> => {
      const [p, mine] = await Promise.all([read('getProposal', [id, BigInt(n)]), read('votedOn', [id, BigInt(n), who])]);
      return { id: n, kind: p.kind, who: p.who, yes: p.votes, proposer: p.proposer, done: p.done, mine, open: !p.done && !f.ended && p.epoch === f.epoch && r <= Number(p.round) + KEEP };
    })),
    Promise.all(lastPays.map(async (n): Promise<Pay> => {
      const [p, mine, due] = await Promise.all([read('getPayday', [id, BigInt(n)]), read('wasMember', [id, who, BigInt(n)]), read('canClaim', [id, BigInt(n), who])]);
      return { round: n, heads: p.heads, opened: p.opened, swept: p.swept, covered: p.covered, mine, due };
    })),
    read('givenBy', [id, who]) as Promise<Hex>, read('heldBy', [id, who]) as Promise<Hex>, read('refunded', [id, who]) as Promise<boolean>,
  ]);
  const list = people.slice(0, 200).map((p, i): Person => {
    const m = members[i], from = Number(m.firstRound);
    return { who: p, from, joined: from > 0 && m.lastRound === 0n, left: m.lastRound !== 0n, votes: from > 0 && m.lastRound === 0n && from <= r, founder: m.founder, late: from === 0 && r > Number(m.invitedRound) + KEEP };
  });
  return {
    id: Number(id), name: f.name as string, organiser: f.organiser as Address, pay: f.pay as bigint, period: Number(f.period), start: Number(f.start),
    open: f.open as boolean, fighting: f.fighting as boolean, lockedAt: Number(f.lockedAt), locked, ended: f.ended as boolean, settled: f.settled as boolean,
    left: f.finalLeft as bigint, totalGiven: f.finalGiven as bigint, count: Number(f.memberCount), voters: Number(voters), round: r,
    people: list, votes, pays, given, held, refunded,
    proof: { round: Number(proof.round), periods: Number(proof.periods), published: proof.published as boolean, recorded: proof.recorded as boolean, shown: proof.shown as Hex },
  };
}

export const balanceHandle = (who: Address) => pub.readContract({ address: TOKEN, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [who] });

/** Funds this wallet runs, belongs to, was invited to or gave to, newest first. */
export async function myFunds(me: Address) {
  const n = Number(await read('fundCount'));
  const ids = Array.from({ length: Math.min(60, n) }, (_, i) => n - i);
  const rows = await Promise.all(ids.map(async (id) => {
    const a = BigInt(id);
    const [f, m, g, h] = await Promise.all([read('getFund', [a]), read('getMember', [a, me]), read('givenBy', [a, me]), read('heldBy', [a, me])]);
    const role = f.organiser.toLowerCase() === me.toLowerCase() ? 'You run it' : m.firstRound > 0n ? 'You’re a member' : m.invitedRound > 0n ? 'You’re invited' : has(g) || has(h) ? 'You gave' : '';
    return { id, name: f.name as string, role, state: f.ended ? 'Ended' : f.fighting ? 'Fighting' : f.open ? 'Saving' : 'Getting ready' };
  }));
  return rows.filter((x) => x.role);
}
