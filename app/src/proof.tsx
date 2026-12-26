import { useEffect, useState } from 'preact/hooks';
import { createPublicClient, decodeEventLog, http, type Hex } from 'viem';
import { EXPLORER, HOLDOUT, REHEARSAL, TOKEN, abi, chain, pub } from './chain';
import { ACL, findChallenge, readLock, readSeen, type Lock, type Seen } from './evidence';
import { readFund, type Fund } from './fund';
import runs from './runs.json';
import { every, explain, short, toUsd, usd } from './words';

type Run = { what: string; fund: number; tx: string; at: string };
const REPO = 'https://github.com/k58v2hbzkk-del/holdout';
const Out = ({ to, children }: { to: string; children: any }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>;
const Bar = () => <span class="hide big" role="img" aria-label="Hidden" />;

/** Loads something, keeps the error in plain words, and lets the reader try again. */
function useRead<T>(job: () => Promise<T>, deps: unknown[]) {
  const [got, setGot] = useState<T>(), [err, setErr] = useState(''), [go, setGo] = useState(0);
  useEffect(() => { let on = true; setErr(''); job().then((x) => on && setGot(x as any)).catch((e) => { console.warn(e); if (on) setErr(explain(e)); }); return () => { on = false; }; }, [...deps, go]);
  return { got, err, again: () => setGo((n) => n + 1) };
}
const Miss = ({ err, again }: { err: string; again: () => void }) => err ? <p class="warn">{err} <button class="quiet" onClick={again}>Try again</button></p> : <p class="soft">Asking the chain…</p>;

/** Who is allowed to open the balance. The answer comes from Zama's permission list, not from us. */
function Locks({ id }: { id: number }) {
  const { got: l, err, again } = useRead<Lock | null>(() => readLock(id), [id]);
  const no = (can: boolean) => can ? <b class="gold">Yes</b> : <b>No</b>;
  return <section><h2>Who can open the balance of fund {id}?</h2>
    {l === undefined || err ? <Miss err={err} again={again} /> : l === null ? <p class="soft">This fund has no money record yet.</p> : <>
      <dl><div><dt>Anyone on the internet</dt><dd>{no(l.anyone)}</dd></div>
        <div><dt>The person who runs the fund</dt><dd>{no(l.organiser || l.anyone)}</dd></div>
        <div><dt>The {l.people} {l.people === 1 ? 'person' : 'people'} on its list</dt><dd>{l.anyone ? <b class="gold">Yes</b> : l.peopleWhoCan ? <b class="gold">{l.peopleWhoCan} can</b> : <b>No</b>}</dd></div></dl>
      <p class="soft">{l.ended ? 'This fund has ended, so its total is open to everyone.' : <>Read just now from <Out to={`${EXPLORER}/address/${ACL}`}>Zama’s permission list</Out>. The key holders check that list before they open any number.</>}</p>
      <details><summary>What the chain stores instead of the amount</summary><code>{l.handle}</code><p class="soft">Search for it as much as you like. It points to a locked number. It isn’t the number.</p></details></>}
  </section>;
}

export function Crack({ fixed }: { fixed?: number }) {
  const { got: id, err, again } = useRead<number | null>(async () => fixed ?? findChallenge(), [fixed]);
  if (id === undefined) return <div class="narrow"><h1>Guess what’s inside.</h1><Miss err={err} again={again} /></div>;
  if (id === null) return <div class="narrow"><h1>Guess what’s inside.</h1><p class="lead">The locked fund isn’t open yet. Come back soon.</p><a class="main" href="#/try">Try Holdout in a minute</a></div>;
  return <Game key={id} id={id} official={!fixed} />;
}

function Game({ id, official }: { id: number; official: boolean }) {
  const { got: f, err, again } = useRead(() => readFund(BigInt(id)) as Promise<Fund | null>, [id]);
  const [say, setSay] = useState('');
  if (f === undefined) return <div class="narrow"><h1>Guess what’s inside.</h1><Miss err={err} again={again} /></div>;
  if (!f) return <div class="narrow"><h1>No fund with that number</h1><a class="second" href="#/">Back</a></div>;
  const n = toUsd(say), here = `${location.origin}${location.pathname}#/crack${official ? '' : `/${id}`}`;
  const post = `my guess: ${usd(n)} is inside this locked fund.\n\nthe balance is on a public blockchain and still nobody can read it.\n\n@Tajudeen what's yours?\n\n${here}`;
  return <div class="fund"><header><div><p class="soft">Open challenge · fund {id} · test money</p><h1>Guess what’s <em>inside.</em></h1>
    <p class="lead">There’s money in this fund, on a public blockchain. Work out how much.</p></div><img class="ball" src="./ball.webp" alt="" /></header>
    <div class="total"><span>Left in the fund</span>{f.settled ? <b>{usd(f.left)}</b> : <Bar />}<small>{f.settled ? 'Opened when the fund ended.' : 'It opens when the fund ends.'}</small></div>
    {f.ended ? <section class="next"><h2>{f.settled ? `It was ${usd(f.left)}` : 'The fund has ended'}</h2><p>{f.settled ? 'Signed by Zama’s key holders and checked by the contract, so nobody could change it.' : 'The number is about to be opened.'}</p><a class="main" href={`#/f/${id}`}>See the fund</a></section>
      : <form class="next" onSubmit={(e) => { e.preventDefault(); if (n) open(`https://x.com/intent/post?text=${encodeURIComponent(post)}`, '_blank', 'noopener'); }}><h2>Your guess</h2>
        <span class="cash"><input id="guess" inputMode="decimal" aria-label="Your guess in dollars" placeholder="0" value={say} onInput={(e) => setSay(e.currentTarget.value)} /></span>
        <button class="main" disabled={!n}>Post my guess on X</button><p class="soft">Your post is your entry, with its time on it. No prize, just proof. Nothing is sent until you press Post.</p></form>}
    <section><h2>Everything you can use</h2><dl>
      <div><dt>Members</dt><dd><b>{f.count}</b></dd></div><div><dt>Pay for each member</dt><dd><b>{usd(f.pay)} every {every(f.period)}</b></dd></div>
      <div><dt>Paydays so far</dt><dd><b>{f.pays.filter((p) => p.opened).length}</b></dd></div></dl>
      <p>Every move is public too: <Out to={`${EXPLORER}/address/${HOLDOUT}`}>who gave and when</Out>, and <Out to={`${EXPLORER}/address/${f.organiser}`}>all the organiser’s history</Out>.</p>
      <p class="soft">A real hint: turning normal dollars into private ones is public. That can give you a ceiling. It won’t give you the answer.</p></section>
    <Locks id={id} />
    <section class="share"><p>Found a real way in? That’s worth more to us than a good guess.</p><a class="second" href={`${REPO}/issues`} target="_blank" rel="noreferrer">Tell us how</a></section></div>;
}

const STEPS: [keyof Seen['did'], string][] = [['create', 'Start a fund'], ['join', 'Join from your own wallet'], ['open', 'Lock the member list'], ['give', 'Give a hidden amount'], ['vote', 'Vote'], ['payday', 'Run a payday'],
  ['collect', 'Collect pay, with a private yes or no'], ['hold', 'Hold a gift back'], ['strength', 'Prove the fund can last, without the number'], ['end', 'End it and open the signed totals'], ['refund', 'Send givers their share back']];

export function Judges() {
  const { got: s, err, again } = useRead<Seen>(readSeen, []);
  const { got: c } = useRead<number | null>(findChallenge, []);
  const pick = c ?? s?.gift ?? s?.newest, list = runs as Run[], heldTx = list.find((r) => r.what === 'Gift held back')?.tx;
  return <div class="fund"><header><div><p class="soft">For judges, and anyone who doubts us</p><h1>Check it <em>yourself.</em></h1><p class="lead">No wallet needed. The numbers on this page come from BNB testnet, right now.</p></div><img class="ball" src="./ball.webp" alt="" /></header>
    <section class="next"><h2>Three quick checks</h2><ol><li><a href="#/try">Try a pretend fund</a>. One minute, no wallet.</li><li>{pick ? <><a href={`#/f/${pick}`}>Open a real fund</a> and look for the balance.</> : 'Open a real fund, once one is running.'}</li><li>Read below who is allowed to open it.</li></ol></section>
    {pick ? <Locks key={pick} id={pick} /> : null}
    <section><h2>On the real network so far</h2>{!s ? <Miss err={err} again={again} /> : <>
      <dl><div><dt>Funds started</dt><dd><b>{s.funds}</b></dd></div><div><dt>Different wallets that joined</dt><dd><b>{s.people}</b></dd></div><div><dt>Paydays run</dt><dd><b>{s.paydays}</b></dd></div></dl>
      <p class="soft">These are test runs, so this isn’t a user count.</p></>}</section>
    {s && <section><h2>What has worked for real</h2><ul class="list">{STEPS.map(([k, w]) => <li><span>{w}</span>{s.did[k] ? <a class="gold" href={`#/f/${s.did[k]}`}>Done in fund {s.did[k]}</a> : k === 'hold' && heldTx ? <Out to={`${EXPLORER}/tx/${heldTx}`}>See the receipt</Out> : <span class="soft">Not on testnet yet</span>}</li>)}</ul><p class="soft">This list fills itself in from the contract’s own records. A held gift leaves no record once it’s taken back, so that one links to its transaction.</p></section>}
    {list.length > 0 && <section><h2>{list.length} receipts</h2><p class="soft">Every action we ran on the contract, one real transaction each. Three of them carry numbers signed by Zama’s key holders.</p><details><summary>See all {list.length}</summary><ul class="list">{list.map((r) => <li><span><b>{r.what}</b><small>Fund {r.fund} · {r.at}</small></span><Out to={`${EXPLORER}/tx/${r.tx}`}>{short(r.tx)}</Out></li>)}</ul></details></section>}
    <section><h2>Read the code</h2><ul class="list">
      <li><span>The live contract</span><Out to={`${EXPLORER}/address/${HOLDOUT}`}>{short(HOLDOUT)}</Out></li>
      <li><span>The private dollars it uses</span><Out to={`${EXPLORER}/address/${TOKEN}`}>{short(TOKEN)}</Out></li>
      <li><span>Independent check that this code is the live code</span><Out to={`https://repo.sourcify.dev/${chain.id}/${HOLDOUT}`}>Exact match</Out></li>
      <li><span>Contract source</span><Out to={`${REPO}/blob/main/contracts/Holdout.sol`}>One file</Out></li>
      <li><span>55 tests, with the attacks we tried</span><Out to={`${REPO}/blob/main/test/holdout.ts`}>Tests</Out></li>
      <li><span>What it can’t protect you from</span><Out to={`${REPO}/blob/main/SECURITY.md`}>12 limits</Out></li></ul></section></div>;
}

// ---- The builder's own page: collects real transactions, and publishes the contract's source code.
const NAMES: Record<string, string> = { FundCreated: 'Fund started', Invited: 'Member invited', Joined: 'Member joined', FundOpened: 'Member list locked', Proposed: 'Vote asked', Voted: 'Vote counted', FightStarted: 'Vote passed, paydays begin', FightStopped: 'Paydays stopped', Given: 'Hidden gift given', Held: 'Gift held back', Released: 'Held money released', HeldTaken: 'Held money taken back', TakenBack: 'Gift taken back', PaydayOpened: 'Payday run', PaydayRetried: 'Payday run again', Claimed: 'Pay collected', ProofChecked: 'Strength asked in private', ProofPublished: 'Strength answer published', ProofRecorded: 'Strength proved', FundEnded: 'Fund ended', FundSettled: 'Signed totals opened', Refunded: 'Share sent back' };
const LOG_RPCS = REHEARSAL ? ['http://127.0.0.1:8545'] : ['https://bsc-testnet-rpc.publicnode.com', 'https://bsc-testnet.drpc.org', 'https://bsc-testnet-dataseed.bnbchain.org', 'https://bsc-testnet.bnbchain.org'];

const stamp = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
/** Where to stop reading: the start of the oldest fund with no saved receipts, or else the last saved receipt. */
async function since() {
  const saved = runs as Run[], known = new Set(saved.map((r) => r.fund)), n = Number(await pub.readContract({ address: HOLDOUT, abi, functionName: 'fundCount' }));
  const fresh = Array.from({ length: n }, (_, i) => i + 1).filter((id) => !known.has(id));
  if (fresh.length) return Number((await pub.readContract({ address: HOLDOUT, abi, functionName: 'getFund', args: [BigInt(fresh[0])] }) as any).start) - 60;
  return Math.max(...saved.map((r) => Date.parse(r.at.replace(' UTC', 'Z').replace(' ', 'T')) / 1000));
}

/** Reads newest first and in small bites, so free servers that forget old history still give us the new part. */
async function collect(say: (t: string) => void): Promise<{ list: Run[]; back: string; all: boolean }> {
  say('Finding where to start…');
  const from = await since(), now = Math.floor(Date.now() / 1000);
  let best: { list: Run[]; back: string; all: boolean } | undefined; const why: string[] = [];
  for (const url of LOG_RPCS) {
    const c = createPublicClient({ chain, transport: http(url, { timeout: 15000, retryCount: 2, retryDelay: 800 }) });
    try {
      let hi = Number(await c.getBlockNumber()), step = 5000, at = now, all = false, tries = 0; const logs: any[] = [];
      const time = async (n: number) => Number((await c.getBlock({ blockNumber: BigInt(n) })).timestamp);
      while (hi >= 0) {
        say(`Reading the chain… ${Math.min(99, Math.round(((now - at) / Math.max(1, now - from)) * 100))}%`);
        const lo = Math.max(0, hi - step + 1);
        try { logs.push(...await c.getLogs({ address: HOLDOUT, fromBlock: BigInt(lo), toBlock: BigInt(hi) })); at = await time(lo); hi = lo - 1; tries = 0; } catch (e: any) {
          if (step > 50) { step = Math.floor(step / 3); continue; }
          if (++tries < 3) { await new Promise((x) => setTimeout(x, 1500)); continue; }
          why.push(`${new URL(url).host}: ${String(e?.details ?? e?.shortMessage ?? e).slice(0, 90)}`); break;
        }
        if (at <= from || lo === 0) { all = true; break; }
      }
      if (!logs.length && !all) continue;
      const blocks = [...new Set(logs.map((l) => l.blockNumber as bigint))], times = new Map<bigint, string>();
      for (let i = 0; i < blocks.length; i += 5) await Promise.all(blocks.slice(i, i + 5).map(async (n) => { times.set(n, stamp(await time(Number(n)))); }));
      logs.sort((a, b) => Number(a.blockNumber - b.blockNumber) || a.logIndex - b.logIndex);
      const rows = logs.map((l) => { const d: any = decodeEventLog({ abi, data: l.data, topics: l.topics }); return { what: NAMES[d.eventName] ?? d.eventName, fund: Number(d.args.fund), tx: l.transactionHash as Hex, at: times.get(l.blockNumber)! }; }).filter((x) => x.fund > 0);
      const old = new Set((runs as Run[]).map((r) => r.tx)), list = [...new Map(rows.map((x) => [x.tx, x])).values()].filter((x) => !old.has(x.tx));
      if (!best || list.length > best.list.length || all) best = { list, back: stamp(at), all };
      if (all) return best;
    } catch (e: any) { why.push(`${new URL(url).host}: ${String(e?.details ?? e?.shortMessage ?? e).slice(0, 90)}`); console.warn(url, e); }
  }
  if (best?.list.length) return best;
  throw new Error(why.join(' | '));
}

async function publish(say: (t: string) => void) {
  const base = 'https://sourcify.dev/server/v2', old = await fetch(`${base}/contract/${chain.id}/${HOLDOUT}`);
  if (old.ok) return 'Already published. Anyone can read the exact code.';
  say('Sending the source code…');
  const body = await (await fetch('./source.json')).text();
  const r = await fetch(`${base}/verify/${chain.id}/${HOLDOUT}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const j = await r.json();
  if (!j.verificationId) throw new Error(j.message ?? 'Sourcify said no');
  for (let i = 0; i < 40; i++) {
    say('Checking it matches the live contract…'); await new Promise((x) => setTimeout(x, 3000));
    const k = await (await fetch(`${base}/verify/${j.verificationId}`)).json();
    if (k.isJobCompleted) { if (k.contract?.match) return `Published. Result: ${k.contract.match}.`; throw new Error(k.error?.message ?? 'It didn’t match'); }
  }
  throw new Error('It is still checking. Try again in a few minutes.');
}

export function Keep() {
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [text, setText] = useState(''), [copied, setCopied] = useState(false);
  const work = (job: () => Promise<string>) => async () => { setBusy(true); try { setMsg(await job()); } catch (e: any) { console.warn(e); setMsg('That didn’t work: ' + String(e?.shortMessage ?? e?.message ?? e).slice(0, 500)); } setBusy(false); };
  return <div class="narrow"><h1>Builder’s page</h1><p class="lead">Two free buttons. No wallet, no fees.</p>
    <button class="main" disabled={busy} onClick={work(async () => { const r = await collect(setMsg); setText(JSON.stringify(r.list)); return `Found ${r.list.length} new actions${r.all ? '' : `, back to ${r.back} only`}. Copy them and send them to Claude.`; })}>1. Collect my receipts</button>
    <button class="main" disabled={busy} onClick={work(() => publish(setMsg))}>2. Publish the contract code</button>
    {msg && <p class="answerline" role="status">{msg}</p>}
    {text && <><textarea id="receipts" readOnly rows={6} aria-label="Receipts" value={text} /><button class="second" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true)).catch(() => {})}>{copied ? 'Copied' : 'Copy the receipts'}</button></>}</div>;
}
