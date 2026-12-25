import { formatUnits, parseUnits, isAddress, getAddress, type Address } from 'viem';

export const usd = (n: bigint) => '$' + Number(formatUnits(n, 6)).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const toUsd = (s: string) => { const t = s.replace(/[$,\s]/g, ''); return /^\d+(\.\d{1,6})?$/.test(t) ? parseUnits(t, 6) : 0n; };
export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const every = (s: number) => ({ 86400: 'day', 604800: 'week', 3600: 'hour' })[s] ?? `${plain(s)}`;
export const plain = (s: number) => {
  s = Math.max(0, Math.round(s));
  const n = (v: number, w: string) => `${v} ${w}${v === 1 ? '' : 's'}`;
  if (s < 60) return n(s, 'second');
  if (s < 3600) return s % 60 && s < 600 ? `${Math.floor(s / 60)} min ${s % 60} sec` : n(Math.round(s / 60), 'minute');
  if (s < 86400) return n(Math.round(s / 3600), 'hour');
  return n(Math.round(s / 86400), 'day');
};

/** Wallet addresses pasted in any shape. Sorted, because the contract wants rising order. */
export function readList(text: string): { ok: Address[]; bad: string[] } {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const ok = [...new Set(parts.filter((p) => isAddress(p, { strict: false })).map((p) => getAddress(p.toLowerCase())))];
  ok.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  return { ok, bad: parts.filter((p) => !isAddress(p, { strict: false })) };
}

const PLAIN: Record<string, string> = {
  NotInvited: 'This wallet has no open invitation. Ask the organiser to invite it.',
  AlreadyMember: 'That wallet is already a member.',
  NotMember: 'Only members can do this, and a new member has to wait for the next payday period first.',
  NoMembers: 'At least one invited person has to join first.',
  AlreadyClaimed: 'You already collected this payday.',
  NotClaimable: 'This payday can’t be collected any more.',
  AlreadyVoted: 'You already voted on this.',
  ProposalClosed: 'That vote is closed. Start a new one.',
  NotFighting: 'Paydays haven’t started yet.',
  OncePerPeriod: 'You can only check once per payday period.',
  NothingToPublish: 'That answer has expired. Check again.',
  NothingToRefund: 'There is nothing to send back to this wallet.',
  AlreadyLocked: 'The first fight has started, so gifts stay in until the fund ends.',
  BadList: 'Check the wallet addresses, and make sure one voting member stays.',
  BadSettings: 'Check the name, the pay and the payday.',
  TooSoon: 'It’s too early for that.',
  Ended: 'This fund has ended.',
  NotOpen: 'This fund isn’t taking gifts yet.',
  REVERTED: 'The network refused that step. Nothing changed.',
};
export function explain(e: any): string {
  const t = [e?.shortMessage, e?.message, e?.cause?.message, e?.details].join(' ');
  if (e?.code === 4001 || /user (rejected|denied)|rejected the request/i.test(t)) return 'You cancelled it in your wallet. Nothing changed.';
  for (const k of Object.keys(PLAIN)) if (new RegExp(`\\b${k}\\b`).test(t)) return PLAIN[k];
  if (/insufficient funds|exceeds the balance|gas required/i.test(t)) return 'This wallet needs a little test BNB for the network fee.';
  if (/timed? ?out|took too long|fetch|network|HTTP/i.test(t)) return 'The connection dropped. Wait a moment and try again.';
  return 'That didn’t work: ' + String(e?.shortMessage ?? e?.message ?? e).split('\n')[0].slice(0, 160);
}
