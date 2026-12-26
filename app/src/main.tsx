import '@fontsource/inter-tight/300.css';
import '@fontsource/inter-tight/500.css';
import '@fontsource/inter-tight/800.css';
import './style.css';
import { render, type ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { encodeAbiParameters, getAddress, type Address, type EIP1193Provider, type Hex } from 'viem';
import type { ZamaSDK } from '@zama-fhe/sdk';
import { DOLLARS, EXPLORER, HOLDOUT, REHEARSAL, TOKEN, abi, dollarsAbi, findWallets, pub, send, tokenAbi, useTestnet, type Wallet, type Write } from './chain';
import { KIND, balanceHandle, chainClock, has, myFunds, readFund, type Fund, type Vote } from './fund';
import { allowReading, lock, mayRead, openZama, patiently } from './private';
import { every, explain, plain, readList, short, toUsd, usd } from './words';
import { Practice } from './practice';
import { Crack, Judges, Keep } from './proof';
import { CHALLENGE, findChallenge, isChallenge } from './evidence';

type Me = { who: Address; provider: EIP1193Provider };
type Note = { text: string; bad?: boolean; busy?: boolean };
type Tools = {
  me?: Me; busy: boolean; now: number;
  run: (what: string, job: (say: (t: string) => void) => Promise<string | void>) => Promise<boolean>;
  tx: (w: Write) => Promise<Hex>; zama: () => Promise<ZamaSDK>; connect: () => void;
};

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const call = (functionName: string, ...args: unknown[]): Write => ({ address: HOLDOUT, abi, functionName, args });
const Logo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11 1.05v21.9A11 11 0 0 1 11 1.05zM13 1.05a11 11 0 0 1 9.95 9.95H13zM22.95 13A11 11 0 0 1 13 22.95V13z" /></svg>;
const Hidden = ({ big }: { big?: boolean }) => <span class={big ? 'hide big' : 'hide'} role="img" aria-label="Hidden" />;
const Who = ({ a, me }: { a: string; me?: Me }) => <a class="who" href={`${EXPLORER}/address/${a}`} target="_blank" rel="noreferrer">{same(a, me?.who) ? 'You' : short(a)}</a>;
const go = (h: string) => { location.hash = h; };

function App() {
  const [hash, setHash] = useState(location.hash);
  const [me, setMe] = useState<Me>();
  const [note, setNote] = useState<Note>();
  const [choose, setChoose] = useState<Wallet[]>();
  const [skew, setSkew] = useState(0);
  const [tick, setTick] = useState(Date.now() / 1000);
  const [beat, setBeat] = useState(0);
  const busy = !!note?.busy;

  useEffect(() => {
    const h = () => { setHash(location.hash); scrollTo(0, 0); };
    addEventListener('hashchange', h);
    const a = setInterval(() => setTick(Date.now() / 1000), 1000);
    const b = setInterval(() => { if (!document.hidden) setBeat((n) => n + 1); }, 9000);
    return () => { removeEventListener('hashchange', h); clearInterval(a); clearInterval(b); };
  }, []);
  useEffect(() => { if (!note || note.busy || note.bad) return; const c = setTimeout(() => setNote(undefined), 7000); return () => clearTimeout(c); }, [note]);
  useEffect(() => { chainClock().then(setSkew).catch(() => {}); }, [beat]);

  const use = async (w: Wallet) => {
    setChoose(undefined);
    try {
      const [a] = (await w.provider.request({ method: 'eth_requestAccounts' })) as Address[];
      await useTestnet(w.provider);
      setMe({ who: getAddress(a), provider: w.provider });
      setNote(undefined);
      (w.provider as any).on?.('accountsChanged', (l: Address[]) => setMe(l[0] ? { who: getAddress(l[0]), provider: w.provider } : undefined));
    } catch (e) { setNote({ text: explain(e), bad: true }); }
  };
  const connect = useCallback(async () => {
    const l = await findWallets();
    if (l.length === 1) void use(l[0]); else setChoose(l);
  }, []);

  const run: Tools['run'] = async (what, job) => {
    if (busy) return false;
    setNote({ text: what, busy: true });
    try {
      const done = await job((t) => setNote({ text: t, busy: true }));
      setNote(done ? { text: done } : undefined);
      setBeat((n) => n + 1);
      return true;
    } catch (e) { console.warn(e); setNote({ text: explain(e), bad: true }); return false; }
  };
  const tools: Tools = {
    me, busy, run, connect, now: tick + skew,
    tx: (w) => send(me!.provider, me!.who, w), zama: () => openZama(me!.provider, me!.who),
  };

  const id = /^#\/f\/(\d+)$/.exec(hash)?.[1], crack = /^#\/crack(?:\/(\d+))?$/.exec(hash);
  const quietPage = hash === '#/try' || hash === '#/judges' || hash === '#/keep' || !!crack;
  return <>
    <nav><a class="mark" href="../"><Logo />Holdout</a>
      {!quietPage && (me ? <span class="pill on">{short(me.who)}</span> : <button class="pill" onClick={connect}>Connect wallet</button>)}</nav>
    <main>{hash === '#/try' ? <Practice /> : id ? <FundPage key={id} id={BigInt(id)} t={tools} beat={beat} /> : crack ? <Crack key={hash} fixed={crack[1] ? Number(crack[1]) : undefined} /> : hash === '#/judges' ? <Judges /> : hash === '#/keep' ? <Keep /> : hash === '#/new' || hash === '#/new/crack' ? <NewFund key={hash} t={tools} challenge={hash === '#/new/crack'} /> : <Home t={tools} beat={beat} />}</main>
    <footer>{REHEARSAL ? 'Rehearsal on this computer. ' : 'BNB testnet. Test money only, not audited. '}<a href="https://github.com/k58v2hbzkk-del/holdout/blob/main/SECURITY.md" target="_blank" rel="noreferrer">What it can and can’t protect</a> · <a href="#/judges">Check it yourself</a></footer>
    {choose && <div class="veil" onClick={() => setChoose(undefined)}><div class="sheet" onClick={(e) => e.stopPropagation()}>
      {choose.length ? <><h2>Pick a wallet</h2>{choose.map((w) => <button class="line" onClick={() => use(w)}>{w.icon && <img src={w.icon} alt="" />}{w.name}</button>)}</> : <NoWallet />}
      <button class="quiet" onClick={() => setChoose(undefined)}>Close</button></div></div>}
    {note && <div class={`note ${note.bad ? 'bad' : ''}`} role="status">{note.busy && <i class="spin" />}<span>{note.text}</span>{!note.busy && <button aria-label="Close message" onClick={() => setNote(undefined)}>×</button>}</div>}
  </>;
}

function NoWallet() {
  const [copied, setCopied] = useState(false);
  const url = location.href, bare = url.replace(/^https?:\/\//, '');
  return <><h2>Open this inside your wallet app</h2><p>This browser has no wallet in it. On a phone, open the page in your wallet’s own browser.</p>
    <a class="line" href={`https://link.metamask.io/dapp/${bare}`}>Open in MetaMask</a>
    <a class="line" href={`https://web3.okx.com/download?deeplink=${encodeURIComponent(`okx://wallet/dapp/url?dappUrl=${encodeURIComponent(url)}`)}`}>Open in OKX Wallet</a>
    <button class="line" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true)).catch(() => {})}>{copied ? 'Link copied' : 'Copy the link'}</button></>;
}

function Home({ t, beat }: { t: Tools; beat: number }) {
  const [mine, setMine] = useState<Awaited<ReturnType<typeof myFunds>>>();
  const [num, setNum] = useState(''), [game, setGame] = useState<number | null>(null);
  useEffect(() => { findChallenge().then(setGame).catch(() => {}); }, []);
  useEffect(() => { if (t.me) myFunds(t.me.who).then(setMine).catch(() => {}); else setMine(undefined); }, [t.me?.who, beat]);
  return <div class="home">
    <img class="ball" src="./ball.webp" alt="" />
    <h1>A group fund <em>with a hidden balance.</em></h1>
    <p class="lead">Save together, vote together, get paid together. Nobody can see how much is left.</p>
    <div class="acts"><button class="main" onClick={() => (t.me ? go('#/new') : t.connect())}>Start a fund</button><a class="second" href="#/try">Try it in a minute</a></div>
    {game && <section><a class="line" href="#/crack"><span><b>Guess what’s inside</b><small>One locked fund. Everyone can look, nobody can see.</small></span><span class="gold">Play</span></a></section>}
    {t.me && <TestMoney t={t} beat={beat} />}
    {t.me && <section><h2>Your funds</h2>
      {!mine ? <p class="soft">Looking…</p> : mine.length ? mine.map((f) => <a class="line" href={`#/f/${f.id}`}><span><b>{f.name}</b><small>{f.role}</small></span><span class="soft">{f.state}</span></a>)
        : <p class="soft">None yet. Start one, or open a link somebody sent you.</p>}
    </section>}
    <section><h2>Open a fund</h2><form class="inline" onSubmit={(e) => { e.preventDefault(); if (/^\d+$/.test(num.trim())) go(`#/f/${num.trim()}`); }}>
      <input id="fundno" inputMode="numeric" placeholder="Fund number" aria-label="Fund number" value={num} onInput={(e) => setNum(e.currentTarget.value)} /><button class="second">Open</button></form></section>
  </div>;
}

function TestMoney({ t, beat }: { t: Tools; beat: number }) {
  const [gas, setGas] = useState<bigint>();
  useEffect(() => { pub.getBalance({ address: t.me!.who }).then(setGas).catch(() => {}); }, [t.me?.who, beat]);
  const get = () => t.run('Making 10,000 test dollars. Approve it in your wallet…', async (say) => {
    const me = t.me!.who, amount = 10_000_000_000n;
    await t.tx({ address: DOLLARS, abi: dollarsAbi, functionName: 'mint', args: [me, amount] });
    if ((await pub.readContract({ address: DOLLARS, abi: dollarsAbi, functionName: 'allowance', args: [me, TOKEN] })) < amount) {
      say('Next: let the private wallet take them. Approve again…');
      await t.tx({ address: DOLLARS, abi: dollarsAbi, functionName: 'approve', args: [TOKEN, 1_000_000_000_000n] });
    }
    say('Last one: hide the amount. Approve again…');
    await t.tx({ address: TOKEN, abi: tokenAbi, functionName: 'wrap', args: [me, amount] });
    return 'Done. You have 10,000 private test dollars.';
  });
  return <section class="money">{gas === 0n && !REHEARSAL && <p class="warn">This wallet has no test BNB for fees. <a href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Get some free</a>, then come back.</p>}
    <div class="split"><p><b>Need test dollars?</b><br /><span class="soft">Free and pretend. Up to three taps in your wallet.</span></p><button class="second" disabled={t.busy} onClick={get}>Get $10,000</button></div></section>;
}

const PERIODS: [number, string][] = [[120, '2 minutes, to try it'], [600, '10 minutes, to test with friends'], [86400, 'Every day'], [604800, 'Every week']];
function NewFund({ t, challenge }: { t: Tools; challenge?: boolean }) {
  const [name, setName] = useState(challenge ? CHALLENGE : ''), [pay, setPay] = useState('500'), [period, setPeriod] = useState(challenge ? 86400 : 120);
  if (!t.me) return <div class="narrow"><h1>Start a fund</h1><p class="lead">Connect a wallet first.</p><button class="main" onClick={t.connect}>Connect wallet</button></div>;
  const make = (e: Event) => { e.preventDefault(); void t.run('Creating your fund. Approve it in your wallet…', async () => {
    const before = (await pub.readContract({ address: HOLDOUT, abi, functionName: 'fundCount' })) as bigint;
    const hash = await t.tx(call('createFund', name.trim(), toUsd(pay), period));
    const { logs } = await pub.getTransactionReceipt({ hash });
    const log = logs.find((l) => same(l.address, HOLDOUT) && l.topics.length === 3);
    go(`#/f/${log ? BigInt(log.topics[1]!) : before + 1n}`);
    return 'Your fund is ready. Now add the people who get paid.';
  }); };
  return <form class="narrow" onSubmit={make}><h1>Start a fund</h1>
    <label for="f-name">Name<input id="f-name" maxLength={60} required value={name} onInput={(e) => setName(e.currentTarget.value)} placeholder="Dockside Strike Fund" /></label>
    <label for="f-pay">Pay for each member, every payday<span class="cash"><input id="f-pay" inputMode="decimal" required value={pay} onInput={(e) => setPay(e.currentTarget.value)} /></span></label>
    <fieldset><legend>Payday comes</legend>{PERIODS.map(([s, w]) => <label class="radio"><input type="radio" name="period" id={`p-${s}`} checked={period === s} onChange={() => setPeriod(s)} /><span>{w}</span></label>)}</fieldset>
    <p class="soft">The name, the pay, the payday and the member list are public. Every gift and the amount left are not.</p>
    <button class="main" disabled={t.busy || !name.trim() || !toUsd(pay)}>Create the fund</button></form>;
}

function FundPage({ id, t, beat }: { id: bigint; t: Tools; beat: number }) {
  const [f, setF] = useState<Fund | null>(), [err, setErr] = useState('');
  const [open, setOpen] = useState<Record<string, bigint | boolean>>({}), [allowed, setAllowed] = useState(false), [bal, setBal] = useState<Hex>();
  const asked = useRef(new Set<string>());
  const me = t.me?.who;
  const load = useCallback(() => readFund(id, me).then((x) => { setF(x as Fund | null); setErr(''); }).catch((e) => setErr(explain(e))), [id, me]);
  useEffect(() => { void load(); if (me) balanceHandle(me).then((h) => setBal(h)).catch((e) => console.warn('balance', e)); }, [load, beat]);
  useEffect(() => { setOpen({}); setBal(undefined); setAllowed(false); asked.current.clear(); if (t.me) t.zama().then(mayRead).then(setAllowed).catch(() => {}); }, [me]);

  // Everything this wallet is allowed to read, and nothing else.
  const mine: [Hex | undefined, Address][] = f && me ? [[bal, TOKEN], [f.given, HOLDOUT], [f.held, HOLDOUT],
    ...f.pays.filter((p) => p.mine && p.opened && !p.due).map((p) => [p.covered, HOLDOUT] as [Hex, Address]),
    ...(same(f.organiser, me) ? [[f.proof.shown, HOLDOUT] as [Hex, Address]] : [])] : [];
  const want = mine.filter(([h]) => has(h)) as [Hex, Address][];
  const key = want.map(([h]) => h).join();
  const reveal = async (z: ZamaSDK) => {
    const todo = want.filter(([h]) => open[h] === undefined && !asked.current.has(h));
    if (!todo.length) return;
    todo.forEach(([h]) => asked.current.add(h));
    try {
      const got = await patiently(() => z.decryption.decryptValues(todo.map(([encryptedValue, contractAddress]) => ({ encryptedValue, contractAddress }))));
      setOpen((o) => ({ ...o, ...(got as any) }));
    } finally { todo.forEach(([h]) => asked.current.delete(h)); }
  };
  useEffect(() => { if (allowed && key) t.zama().then(reveal).catch((e) => console.warn('reading', e)); }, [allowed, key]);
  const unlock = () => t.run('Sign once in your wallet to see your own numbers. It costs nothing…', async (say) => {
    const z = await t.zama(); await allowReading(z); say('Opening your numbers…'); setAllowed(true); await reveal(z);
  });
  const num = (h?: Hex) => (h === undefined ? <span class="soft">Checking…</span> : !has(h) ? <b>$0</b> : typeof open[h] === 'bigint' ? <b>{usd(open[h] as bigint)}</b> : <Hidden />);

  if (err && !f) return <div class="narrow"><h1>Can’t reach the network</h1><p class="lead">{err}</p><button class="main" onClick={load}>Try again</button></div>;
  if (f === undefined) return <div class="narrow"><p class="lead">Opening the fund…</p></div>;
  if (f === null) return <div class="narrow"><h1>No fund with that number</h1><a class="second" href="#/">Back</a></div>;
  const mePerson = f.people.find((p) => same(p.who, me));
  const boss = same(f.organiser, me);
  const p = { f, t, id, mePerson, boss, open, num };
  return <div class="fund">
    <header><div><p class="soft">Fund {f.id} · {f.ended ? 'Ended' : f.fighting ? (f.locked ? 'Paydays are on' : 'Starting soon') : f.open ? 'Saving' : 'Getting ready'}</p><h1>{f.name}</h1>
      <p class="lead">{usd(f.pay)} for each member, every {every(f.period)}</p></div><img class="ball" src="./ball.webp" alt="" /></header>
    <div class="total"><span>Left in the fund</span>{f.settled ? <b>{usd(f.left)}</b> : <Hidden big />}<small>{f.settled ? 'Opened because the fund has ended.' : f.ended ? 'The fund has ended, so this can be opened now.' : 'Nobody can see this. Not the organiser, not us.'}</small></div>
    <Next {...p} allowed={allowed} unlock={unlock} />
    {f.open && !f.ended && <Give {...p} />}
    {!f.open && !f.ended && <section><h2>Give</h2><p class="soft">{!boss ? 'Giving starts once the organiser locks the member list.' : f.count ? 'Giving starts when you tap “Lock the list and open” above.' : 'Giving starts after somebody joins and you lock the list.'}</p></section>}
    {t.me && bal !== undefined && !has(bal) && !f.ended && <TestMoney t={t} beat={beat} />}
    {me && <Mine {...p} allowed={allowed} unlock={unlock} bal={bal} />}
    <People {...p} />
    {f.open && <Votes {...p} />}
    {f.fighting && f.locked && <Pays {...p} />}
    {boss && f.locked && !f.ended && <Strength {...p} allowed={allowed} unlock={unlock} />}
    {f.proof.recorded && <section class="proved"><h2>{f.proof.periods ? `Proved: could last ${f.proof.periods} more payday${f.proof.periods === 1 ? '' : 's'} or longer` : 'The organiser published a “no”'}</h2><p class="soft">Checked in payday period {f.proof.round}. Signed by Zama’s network, so it can’t be faked.</p></section>}
    {isChallenge(f.name) && f.open && <section class="share"><p>This is a guessing game. Send people here.</p><a class="second" href={`#/crack/${f.id}`}>Open the game</a></section>}
    <Share id={f.id} />
  </div>;
}

type P = { f: Fund; t: Tools; id: bigint; mePerson?: Fund['people'][number]; boss: boolean; open: Record<string, bigint | boolean>; num: (h?: Hex) => ComponentChildren };
const nextRound = (f: Fund, now: number) => Math.max(0, f.start + f.round * f.period - now);
const needed = (f: Fund) => Math.floor(f.voters / 2) + 1;

const Panel = ({ title, children }: { title: string; children?: ComponentChildren }) => <section class="next"><h2>{title}</h2>{children}</section>;

/** One panel that always says the next useful thing for this person. */
function Next({ f, t, id, mePerson, boss, open, allowed, unlock }: P & { allowed: boolean; unlock: () => void }) {
  const [say, setSay] = useState(''), [took, setTook] = useState('');
  const wait = nextRound(f, t.now), start = f.votes.find((v) => v.open && v.kind === KIND.Start);
  const doIt = (what: string, w: Write, done: string) => t.run(`${what} Approve it in your wallet…`, async () => { await t.tx(w); return done; });
  const cur = f.pays[0], invited = mePerson && mePerson.from === 0 && !mePerson.late && (!mePerson.founder || !f.open);

  if (f.ended) {
    if (!f.settled) return <Panel title="The fund has ended"><p>Open the final totals so everyone who gave can get their share back.</p><button class="main" disabled={t.busy || !t.me} onClick={() => t.run('Opening the final totals…', async (s) => {
      const z = await t.zama();
      const [a, b] = (await Promise.all(['poolOf', 'totalOf'].map((functionName) => pub.readContract({ address: HOLDOUT, abi, functionName, args: [id] })))) as Hex[];
      const r = await patiently(() => z.decryption.decryptPublicValues([a, b]));
      s('Writing them on the chain. Approve it in your wallet…');
      await t.tx(call('settle', id, r.clearValues[a], r.clearValues[b], r.decryptionProof));
      return 'The totals are open. Givers can take their share.';
    })}>Open the totals</button></Panel>;
    if (has(f.given) && !f.refunded) return <Panel title="Take your share back"><p>{usd(f.left)} is left from {usd(f.totalGiven)} given. You get your fair part.</p><button class="main" disabled={t.busy} onClick={() => doIt('Sending your share back.', call('refund', id), 'Your share is back in your wallet.')}>Send it to me</button></Panel>;
    return <Panel title={f.refunded ? 'Your share is back in your wallet' : 'This fund has ended'}><p>{usd(f.left)} was left from {usd(f.totalGiven)} given. It goes back to the people who gave.</p></Panel>;
  }
  if (invited) return <Panel title="You’re invited"><p>Join, and you’ll be paid {usd(f.pay)} every payday once the fight starts.</p><button class="main" disabled={t.busy} onClick={() => doIt('Joining the fund.', call('join', id), 'You’re in. You can vote from the next payday period.')}>Join this fund</button></Panel>;
  if (!f.open) {
    if (!boss) return <Panel title="Not open yet"><p>The founding members are joining. Gifts start after the organiser locks the list.</p></Panel>;
    const l = readList(say);
    return <Panel title="Who gets paid?"><p>Paste their wallet addresses. Each person joins from their own wallet.</p>
      <textarea id="invite" rows={3} aria-label="Wallet addresses" placeholder="0x…" value={say} onInput={(e) => setSay(e.currentTarget.value)} />
      {!mePerson && !l.ok.some((a) => same(a, t.me?.who)) && <button class="quiet" type="button" onClick={() => setSay((say.trim() + '\n' + t.me!.who).trim())}>+ Add me</button>}
      {l.bad.length > 0 && <p class="warn">Not a wallet address: {l.bad[0].slice(0, 24)}</p>}
      <div class="acts"><button class={f.count ? 'second' : 'main'} disabled={t.busy || !l.ok.length || !!l.bad.length} onClick={async () => { if (await doIt('Sending the invitations.', call('inviteFounders', id, l.ok), 'Invited. Now each person opens this page and taps Join.')) setSay(''); }}>Invite {l.ok.length || ''}</button>
        {f.count > 0 && <button class="main" disabled={t.busy} onClick={() => doIt('Locking the list.', call('openFund', id), 'Open. Anyone can give now.')}>Lock the list and open</button>}</div>
      {f.count > 0 && <p class="soft">{f.count} joined. After you lock the list, only members’ votes can change it.</p>}</Panel>;
  }
  if (!f.fighting) {
    if (mePerson?.votes) {
      if (start) return <Panel title={start.mine ? 'Waiting for more votes' : 'Start the paydays?'}><p>{start.yes} of {f.voters} said yes. It needs {needed(f)}.</p>{!start.mine && <button class="main" disabled={t.busy} onClick={() => doIt('Sending your vote.', call('vote', id, BigInt(start.id)), 'You voted yes.')}>Vote yes</button>}</Panel>;
      return <Panel title="Ready to start?"><p>When more than half say yes, paydays begin after a warning period. Until then, everyone who gave can still take it back.</p><button class="main" disabled={t.busy} onClick={() => doIt('Asking everyone to start.', call('propose', id, KIND.Start, []), f.voters === 1 ? 'It passed. The warning period has begun.' : 'Asked. The others can vote now.')}>Ask to start paydays</button></Panel>;
    }
    if (mePerson?.joined) return <Panel title={`You can vote in ${plain(wait)}`}><p>New members wait for the next payday period, so nobody can pack a vote.</p></Panel>;
    return <Panel title="Saving up"><p>{f.count} member{f.count === 1 ? '' : 's'} so far. Paydays start when they vote for it.</p></Panel>;
  }
  if (!f.locked) return <Panel title={`Paydays start in ${plain(f.lockedAt - t.now)}`}><p>This is the warning period. If you gave money and don’t trust this, take it back now.</p></Panel>;
  const last = f.pays.find((p) => p.round < cur.round && has(p.covered) && open[p.covered] !== undefined);
  if (!cur.opened) return <Panel title="It’s payday">{last && <p>Your last answer was <b>{open[last.covered] ? 'yes, this one is covered' : 'no, this one may be short'}</b>.</p>}<p>Anyone can press this. It pays every member in full, or nobody.</p><button class="main" disabled={t.busy || !t.me} onClick={() => doIt('Running payday.', call('runPayday', id), 'Payday is open. Members can collect.')}>Run payday</button></Panel>;
  const due = f.pays.find((p) => p.due);
  // The network needs a moment to catch up. Until then, don't offer the same pay again.
  const key = due ? `${t.me}-${due.round}` : '';
  if (due && took === key) return <Panel title="Collected"><p>Your pay is on its way. This page updates in a few seconds.</p></Panel>;
  if (due) return <Panel title={due.round === cur.round ? 'Your pay is ready' : 'You have pay waiting'}><p>Collect it, and you’ll also learn if the next payday is covered.</p><button class="main" disabled={t.busy} onClick={async () => { if (await doIt('Collecting your pay.', call('claim', id, BigInt(due.round)), 'Collected. Your balance shows the pay once the network catches up.')) { setTook(key); setTimeout(() => setTook(''), 20000); } }}>Collect {usd(f.pay)}</button></Panel>;
  const ans = has(cur.covered) ? open[cur.covered] : undefined;
  if (cur.mine) return <Panel title="Is the next payday covered?"><p class={`answer ${ans === undefined ? '' : ans ? 'yes' : 'no'}`}>{ans === undefined ? <Hidden big /> : ans ? 'Yes' : 'No'}</p>{ans === undefined && !allowed && <button class="main" disabled={t.busy} onClick={unlock}>Open my answer</button>}
    <p class="soft">{ans !== undefined ? `Next payday in ${plain(wait)}.` : allowed ? 'Opening it…' : 'Only members who collected can open this.'}</p>
    {ans === false && <button class="second" disabled={t.busy} onClick={() => doIt('Trying the payday again.', call('runPayday', id), 'Done. If more money arrived, collect again.')}>Fund was short? Run it again</button>}</Panel>;
  return <Panel title={`Next payday in ${plain(wait)}`}><p>{cur.heads} member{cur.heads === 1 ? '' : 's'} can collect right now.</p></Panel>;
}

function Give({ f, t, id }: P) {
  const [amount, setAmount] = useState(''), [hold, setHold] = useState(!isChallenge(f.name));
  const n = toUsd(amount);
  const give = (e: Event) => { e.preventDefault(); if (!t.me) return t.connect(); void t.run('Hiding the amount on your phone. The first time can take a minute…', async (say) => {
    const z = await t.zama();
    const [h, proof] = await lock(z, n, 'euint64', TOKEN, t.me!.who);
    say('Ready. Approve it in your wallet…');
    await t.tx({ address: TOKEN, abi: tokenAbi, functionName: 'confidentialTransferAndCall', args: [HOLDOUT, h, proof, encodeAbiParameters([{ type: 'uint256' }, { type: 'bool' }], [id, hold])] });
    setAmount('');
    return hold ? 'Done. It’s set aside for this fund and still yours.' : 'Given. Only you can see how much.';
  }); };
  return <section><h2>Give</h2><form onSubmit={give}>
    <p class="soft">Goes to {f.count} member{f.count === 1 ? '' : 's'}, listed below. Check them first. Turning normal dollars into private ones is public, so turn more than you plan to give. Then nobody can work out your gift.</p>
    <span class="cash large"><input id="amount" inputMode="decimal" aria-label="Amount in dollars" placeholder="0" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} /></span>
    <label class="radio"><input type="radio" name="hold" id="hold-yes" checked={hold} onChange={() => setHold(true)} /><span>Hold it for me<small>Still yours. Release it bit by bit, or take it back any time.</small></span></label>
    <label class="radio"><input type="radio" name="hold" id="hold-no" checked={!hold} onChange={() => setHold(false)} /><span>Give it all now<small>{f.locked ? 'You can’t take this back. You only get a share of what’s left at the end.' : 'You can take it back only until paydays start.'}</small></span></label>
    <button class="main" disabled={t.busy || (!!t.me && !n)}>{!t.me ? 'Connect wallet to give' : hold ? 'Hold it for this fund' : 'Give it now'}</button></form></section>;
}

function Mine({ f, t, id, num, allowed, unlock, bal }: P & { allowed: boolean; unlock: () => void; bal?: Hex }) {
  const [amount, setAmount] = useState('');
  const any = has(bal) || has(f.given) || has(f.held);
  const doIt = (what: string, w: Write, done: string) => t.run(`${what} Approve it in your wallet…`, async () => { await t.tx(w); return done; });
  return <section><div class="split"><h2>Your money</h2>{!allowed && any && <button class="second" disabled={t.busy} onClick={unlock}>Show my numbers</button>}</div>
    <dl><div><dt>In your wallet</dt><dd>{num(bal)}</dd></div>
      <div><dt>Held for this fund</dt><dd>{num(f.held)}</dd></div>
      <div><dt>Given to this fund</dt><dd>{num(f.given)}</dd></div></dl>
    {has(f.held) && !f.ended && <form class="inline" onSubmit={(e) => { e.preventDefault(); void t.run('Hiding the amount…', async (say) => {
      const [h, proof] = await lock(await t.zama(), toUsd(amount), 'euint64', HOLDOUT, t.me!.who);
      say('Ready. Approve it in your wallet…'); await t.tx(call('release', id, h, proof)); setAmount(''); return 'Released. If you asked for more than you hold, nothing moved.';
    }); }}><span class="cash"><input id="release" inputMode="decimal" aria-label="Amount to release" placeholder="Amount" value={amount} onInput={(e) => setAmount(e.currentTarget.value)} /></span><button class="second" disabled={t.busy || !toUsd(amount)}>Release to fund</button></form>}
    <div class="acts">{has(f.held) && <button class="quiet" disabled={t.busy} onClick={() => doIt('Taking your held money back.', call('takeHeld', id), 'It’s back in your wallet.')}>Take back what I hold</button>}
      {has(f.given) && !f.locked && !f.ended && <button class="quiet" disabled={t.busy} onClick={() => doIt('Taking your gift back.', call('takeBack', id), 'Your gift is back in your wallet.')}>Take back my gift</button>}</div></section>;
}

function People({ f, t }: P) {
  const shown = f.people.filter((p) => !p.left);
  return <section><h2>Who gets paid</h2>{shown.length ? <ul class="list">{shown.map((p) => <li><Who a={p.who} me={t.me} /><span class="soft">{p.votes ? 'Member' : p.joined ? 'Joined, votes next period' : p.late || (p.founder && f.open) ? 'Never joined' : 'Invited'}</span></li>)}</ul> : <p class="soft">Nobody yet.</p>}
    <p class="soft">Run by <Who a={f.organiser} me={t.me} />, who can’t change this list alone once the fund is open.</p></section>;
}

const TITLE = ['Invite', 'Remove', 'Start the paydays', 'Stop the paydays', 'End the fund and send back what’s left'];
function Votes({ f, t, id, mePerson, boss }: P) {
  const [ask, setAsk] = useState<number>(), [text, setText] = useState('');
  const may = !f.ended && (mePerson?.votes || boss), l = readList(text);
  const put = async (kind: number, who: Address[] = []) => { if (await t.run('Asking the members. Approve it in your wallet…', async () => { await t.tx(call('propose', id, kind, who)); return f.voters === 1 ? 'Done. Yours is the only vote, so it passed.' : 'Done. It passes when more than half say yes.'; })) { setAsk(undefined); setText(''); } };
  const line = (v: Vote) => <li class="vote"><div><b>{TITLE[v.kind]} {v.who.map(short).join(', ')}</b><small>{v.done ? 'Passed' : v.open ? `${v.yes} yes, needs ${needed(f)}` : 'Closed'}</small></div>
    {v.open && mePerson?.votes && !v.mine && <button class="second" disabled={t.busy} onClick={() => t.run('Sending your vote. Approve it in your wallet…', async () => { await t.tx(call('vote', id, BigInt(v.id))); return 'You voted yes.'; })}>Vote yes</button>}</li>;
  return <section><h2>Votes</h2>{f.votes.length ? <ul class="list">{[...f.votes.filter((v) => v.open), ...f.votes.filter((v) => !v.open).slice(0, 6)].map(line)}</ul> : <p class="soft">No votes yet.</p>}
    {may && <><div class="acts"><button class="quiet" onClick={() => setAsk(ask === KIND.Invite ? undefined : KIND.Invite)}>Invite someone</button><button class="quiet" onClick={() => setAsk(ask === KIND.Remove ? undefined : KIND.Remove)}>Remove someone</button>
      {f.fighting && <button class="quiet" disabled={t.busy} onClick={() => put(KIND.Stop)}>Stop paydays</button>}<button class="quiet" disabled={t.busy} onClick={() => setAsk(KIND.End)}>End the fund</button></div>
      {ask === KIND.End && <div class="ask"><p>If more than half agree, the fund closes for good and what’s left goes back to the givers.</p><button class="main" disabled={t.busy} onClick={() => put(KIND.End)}>Ask to end it</button></div>}
      {(ask === KIND.Invite || ask === KIND.Remove) && <div class="ask"><textarea id="ask" rows={2} aria-label="Wallet addresses" placeholder="0x…" value={text} onInput={(e) => setText(e.currentTarget.value)} /><button class="main" disabled={t.busy || !l.ok.length || !!l.bad.length} onClick={() => put(ask, l.ok)}>{ask === KIND.Invite ? 'Ask to invite' : 'Ask to remove'}</button></div>}</>}</section>;
}

function Pays({ f, t, id, open }: P) {
  const rows = f.pays.filter((p) => p.opened);
  if (!rows.length) return null;
  return <section><h2>Paydays</h2><ul class="list">{rows.map((p) => <li><span><b>Period {p.round}</b><small>{p.heads} member{p.heads === 1 ? '' : 's'}</small></span>
    <span class="soft">{p.swept ? 'Closed' : p.due ? 'Waiting for you' : p.mine ? <>Next covered? {open[p.covered] === undefined ? <Hidden /> : open[p.covered] ? 'Yes' : 'No'}</> : 'Paid out privately'}</span>
    {!p.swept && f.round > p.round + 4 && t.me && <button class="quiet" disabled={t.busy} onClick={() => t.run('Returning uncollected pay. Approve it in your wallet…', async () => { await t.tx(call('sweep', id, BigInt(p.round))); return 'Uncollected pay went back into the fund.'; })}>Return uncollected pay</button>}</li>)}</ul></section>;
}

function Strength({ f, t, id, open, allowed, unlock }: P & { allowed: boolean; unlock: () => void }) {
  const [n, setN] = useState('4');
  const q = f.proof, fresh = q.round === f.round, ans = has(q.shown) ? open[q.shown] : undefined, val = Number(n);
  return <section><h2>Show strength, hide the number</h2><p class="soft">Ask in private if the fund can last. If it’s a yes, you can publish it with proof. Once per payday period.</p>
    {!fresh && <form class="inline" onSubmit={(e) => { e.preventDefault(); void t.run('Hiding your question…', async (say) => {
      const [h, proof] = await lock(await t.zama(), BigInt(val), 'euint8', HOLDOUT, t.me!.who);
      say('Ready. Approve it in your wallet…'); await t.tx(call('checkRunway', id, h, proof)); return 'Asked. The answer opens below for you only.';
    }); }}><input id="runway" inputMode="numeric" aria-label="Paydays to check" value={n} onInput={(e) => setN(e.currentTarget.value)} /><button class="second" disabled={t.busy || !(val >= 1 && val <= 255)}>Can we last {n || '…'} payday{val === 1 ? '' : 's'}?</button></form>}
    {fresh && ans === undefined && !allowed && <button class="second" disabled={t.busy} onClick={unlock}>Open the answer</button>}
    {fresh && <p>Your private answer: {ans === undefined ? <Hidden /> : ans ? <b class="gold">Yes, {String(ans)} payday{Number(ans) === 1 ? '' : 's'} or more</b> : <b>No. Only you know.</b>}</p>}
    {fresh && !q.published && !!ans && <button class="main" disabled={t.busy} onClick={() => t.run('Publishing the yes. Approve it in your wallet…', async () => { await t.tx(call('publishRunway', id)); return 'Published. One more step: write the proof.'; })}>Publish the yes</button>}
    {q.published && !q.recorded && <button class="main" disabled={t.busy} onClick={() => t.run('Getting the signed proof…', async (say) => {
      const r = await patiently(async () => (await t.zama()).decryption.decryptPublicValues([q.shown]));
      say('Writing it on the chain. Approve it in your wallet…'); await t.tx(call('recordRunway', id, Number(r.clearValues[q.shown]), r.decryptionProof)); return 'Proved. Everyone can see it now.';
    })}>Write the proof</button>}</section>;
}

function Share({ id }: { id: number }) {
  const [done, setDone] = useState(false), url = `${location.origin}${location.pathname}#/f/${id}`;
  return <section class="share"><p>Send this page to members and givers.</p><button class="second" onClick={() => navigator.clipboard.writeText(url).then(() => setDone(true)).catch(() => {})}>{done ? 'Link copied' : 'Copy the link'}</button></section>;
}

render(<App />, document.getElementById('app')!);
