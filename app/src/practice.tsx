import { useState } from 'preact/hooks';
import { usd } from './words';

const Bar = () => <span class="hide" role="img" aria-label="Hidden" />;
type Row = [string, string, string]; // what, you see, they see ('' = hidden)

/** A pretend fund that runs inside the page. It never touches a wallet or the network, and says so. */
export function Practice() {
  const [step, setStep] = useState(0), [gift, setGift] = useState(2000), [eyes, setEyes] = useState<'you' | 'them'>('you');
  const cost = 1500, inside = gift + 1800, after = inside - cost, covered = after >= cost;
  const steps: { h: string; p: string; b: string }[] = [
    { h: 'Three friends are about to fight a case.', p: 'Their fund already has some money. You decide to help. How much will you give?', b: `Give ${usd(BigInt(gift) * 1_000_000n)}` },
    { h: 'Your gift is in.', p: 'Now you’re also a member. Vote to start the paydays.', b: 'Vote yes' },
    { h: 'It passed, 2 votes out of 3.', p: 'Each member gets $500. Run the payday. It pays all three in full, or nobody.', b: 'Run payday' },
    { h: 'Your $500 is ready.', p: 'Collect it. You’ll also learn one thing about the fund.', b: 'Collect $500' },
    { h: `Is the next payday covered? ${covered ? 'Yes.' : 'No.'}`, p: covered ? 'That’s all a member ever learns. You still can’t see the amount.' : 'That’s an early warning for members only. Outsiders see nothing. Go back and give more to see it change.', b: 'Start again' },
  ];
  const s = steps[step];
  const rows: Row[] = [['Members', '3', '3'], ['Pay each payday', '$500', '$500'], ['Your gift', step ? `$${gift.toLocaleString('en-US')}` : '$0', ''],
    ['You collected', step === 4 ? '$500' : '$0', ''], ['Next payday covered', step === 4 ? (covered ? 'Yes' : 'No') : 'Collect first', ''], ['Left in the fund', '', '']];
  return <div class="fund practice"><header><div><p class="soft">Practice. Pretend money, no wallet, nothing sent anywhere.</p><h1>Try Holdout <em>in a minute.</em></h1></div><img class="ball" src="./ball.webp" alt="" /></header>
    <section class="next"><div class="dots" aria-label={`Step ${step + 1} of 5`}>{steps.map((_, i) => <i class={i <= step ? 'on' : ''} />)}</div><h2>{s.h}</h2><p>{s.p}</p>
      {step === 0 && <><input type="range" id="p-gift" aria-label="Your gift" min={100} max={5000} step={100} value={gift} onInput={(e) => setGift(Number(e.currentTarget.value))} /></>}
      <button class="main" onClick={() => setStep((step + 1) % 5)}>{s.b}</button></section>
    <section><div class="tabs"><button aria-pressed={eyes === 'you'} onClick={() => setEyes('you')}>What you see</button><button aria-pressed={eyes === 'them'} onClick={() => setEyes('them')}>What the other side sees</button></div>
      <dl>{rows.map(([w, a, b]) => { const v = eyes === 'you' ? a : b; return <div><dt>{w}</dt><dd>{v ? <b>{v}</b> : <Bar />}</dd></div>; })}</dl></section>
    <div class="acts"><a class="second" href="#/">Use the real one on testnet</a></div></div>;
}
