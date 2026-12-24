import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, parseUnits, zeroAddress } from 'viem';

const usd = (n: number) => parseUnits(String(n), 6);
const WEEK = 7 * 86400;

void describe('Holdout', async () => {
  const { fhevm, viem, networkHelpers } = (await network.create()) as any;
  const pub = await viem.getPublicClient();
  const [org, ana, ben, cy, donor, boss, heir, dee] = await viem.getWalletClients();
  const at = (w: any) => w.account.address as `0x${string}`;
  const as = (w: any) => ({ account: w.account });

  const next = async (n = 1) => networkHelpers.time.increase(n * WEEK);
  const no = (p: Promise<unknown>, name: string) =>
    assert.rejects(p, (e: any) => { const t = String(e?.message) + String(e?.details); assert.match(t, new RegExp(name)); return true; });

  const sorted = (ws: any[]) => ws.map(at).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  /** Members change the list together: the first proposes, the rest vote until it passes. */
  const change = async ({ h }: any, removal: boolean, who: any[], voters: any[]) => {
    await h.write.propose([1n, removal, sorted(who)], as(voters[0]));
    const pid = await h.read.proposalCount([1n]);
    for (const w of voters.slice(1)) await h.write.vote([1n, pid], as(w));
    assert.equal((await h.read.getProposal([1n, pid])).done, true);
  };

  /** Fund 1 with three members, already past their waiting period. */
  const setup = async (members = [ana, ben, cy]) => {
    const t = await viem.deployContract('PlayUSD');
    const h = await viem.deployContract('Holdout', [t.address]);
    for (const w of [donor, boss]) await t.write.mint([at(w), usd(1_000_000)]);
    await h.write.createFund(['Dock workers', usd(500), WEEK, at(heir)], as(org));
    await h.write.addFounders([1n, sorted(members)], as(org));
    await h.write.openFund([1n], as(org));
    await next();
    return { t, h };
  };
  const give = async ({ t, h }: any, w: any, amount: number, id = 1n) => {
    const e = await fhevm.helpers.encryptUint64({ value: usd(amount), contractAddress: t.address, userAddress: at(w) });
    return t.write.confidentialTransferAndCall(
      [h.address, e.externalEuint64, e.inputProof, encodeAbiParameters([{ type: 'uint256' }], [id])], as(w));
  };
  const bal = async ({ t }: any, w: any) =>
    fhevm.helpers.decryptUint64({ euint64: await t.read.confidentialBalanceOf([at(w)]), contractAddress: t.address, userAddress: at(w) });
  const pool = async ({ h }: any, id = 1n) => fhevm.cleartextDb.readUint64({ euint64: await h.read.poolOf([id]) });
  const pay = async ({ h }: any, who = [ana, ben, cy], id = 1n) => {
    const r = await h.read.round([id]);
    await h.write.openPayday([id]);
    for (const w of who) await h.write.claim([id, r], as(w));
    return r;
  };
  const covered = async ({ h }: any, w: any, r: bigint) =>
    fhevm.helpers.decryptBool({ ebool: (await h.read.getPayday([1n, r])).covered, contractAddress: h.address, userAddress: at(w) });
  const ask = async ({ h }: any, n: number, w = org) => {
    const e = await fhevm.helpers.encryptUint8({ value: n, contractAddress: h.address, userAddress: at(w) });
    return h.write.checkRunway([1n, e.externalEuint8, e.inputProof], as(w));
  };

  await describe('normal life of a fund', async () => {
    await it('takes gifts, pays everyone the same, warns members before it runs out', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      const r1 = await pay(s);
      for (const w of [ana, ben, cy]) assert.equal(await bal(s, w), usd(500));
      assert.equal(await covered(s, ana, r1), true);
      await next();
      const r2 = await pay(s);
      assert.equal(await bal(s, ben), usd(1000));
      assert.equal(await covered(s, ben, r2), false);
      assert.equal(await pool(s), 0n);
    });

    await it('a giver can read their own total and nobody else can', async () => {
      const s = await setup();
      await give(s, donor, 100); await give(s, donor, 50);
      const g = await s.h.read.givenBy([1n, at(donor)]);
      const q = { euint64: g, contractAddress: s.h.address };
      assert.equal(await fhevm.helpers.decryptUint64({ ...q, userAddress: at(donor) }), usd(150));
      for (const w of [org, ana, boss]) await assert.rejects(fhevm.helpers.decryptUint64({ ...q, userAddress: at(w) }));
    });

    await it('members can end it by more than half, and what is left goes to the named successor', async () => {
      const s = await setup();
      await give(s, donor, 900);
      await s.h.write.voteToEnd([1n], as(ana));
      assert.equal((await s.h.read.getFund([1n])).ended, false);
      await s.h.write.voteToEnd([1n], as(ben));
      assert.equal((await s.h.read.getFund([1n])).ended, true);
      assert.equal(await bal(s, heir), usd(900));
      await no(give(s, donor, 5), 'Ended');
      await no(s.h.write.openPayday([1n]), 'Ended');
    });

    await it('pay already set aside can still be collected after the fund ends', async () => {
      const s = await setup();
      await give(s, donor, 1500);
      const r = await pay(s, [ana]);
      await s.h.write.voteToEnd([1n], as(ana)); await s.h.write.voteToEnd([1n], as(ben));
      await s.h.write.claim([1n, r], as(cy));
      assert.equal(await bal(s, cy), usd(500));
    });
  });

  await describe('trying to count the money', async () => {
    await it('nobody can open the amount left: public, boss, member, organiser, giver', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await pay(s);
      const h = await s.h.read.poolOf([1n]);
      await assert.rejects(fhevm.helpers.decryptPublicUint64({ euint64: h }));
      for (const w of [boss, ana, org, donor])
        await assert.rejects(fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.h.address, userAddress: at(w) }));
    });

    await it('the members-only answer is closed to outsiders, the organiser, and members who did not collect', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      const r = await pay(s, [ana]);
      assert.equal(await covered(s, ana, r), true);
      for (const w of [boss, org, ben]) await assert.rejects(covered(s, w, r));
    });

    await it('a runway "no" stays private, and the number asked is never in the open', async () => {
      const s = await setup();
      await give(s, donor, 3000); // two periods
      await ask(s, 3);
      const p = await s.h.read.getProof([1n]);
      const q = { euint8: p.shown, contractAddress: s.h.address };
      assert.equal(await fhevm.helpers.decryptUint8({ ...q, userAddress: at(org) }), 0);
      await assert.rejects(fhevm.helpers.decryptPublicUint8({ euint8: p.shown }));
      await assert.rejects(fhevm.helpers.decryptUint8({ ...q, userAddress: at(boss) }));
    });

    await it('the organiser gets one question per period, so cannot search for the total', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await ask(s, 2); await no(ask(s, 1), 'OncePerPeriod');
      await next(); await ask(s, 1);
    });

    await it('a member spy only learns the end is near one payday before it', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      let weeks = 0;
      for (;;) { const r = await pay(s); weeks++; if (!(await covered(s, cy, r))) break; await next(); }
      assert.equal(weeks, 6);
    });
  });

  await describe('trying to lie about strength', async () => {
    await it('a true claim can be published and written onchain with a signature check', async () => {
      const s = await setup();
      await give(s, donor, 6500);
      await ask(s, 4); await s.h.write.publishRunway([1n], as(org));
      const { shown } = await s.h.read.getProof([1n]);
      const { clearValue, checkSignaturesArgs: c } = await fhevm.helpers.decryptPublicUint8WithSignatures({ euint8: shown });
      assert.equal(clearValue, 4);
      await assert.rejects(s.h.write.recordRunway([1n, 9, c.decryptionProof], as(boss)));
      await s.h.write.recordRunway([1n, 4, c.decryptionProof], as(boss));
      assert.equal((await s.h.read.getProof([1n])).periods, 4);
      await no(s.h.write.recordRunway([1n, 4, c.decryptionProof], as(boss)), 'NothingToPublish');
    });

    await it('publishing a false claim shows zero', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await ask(s, 40); await s.h.write.publishRunway([1n], as(org));
      assert.equal(await fhevm.helpers.decryptPublicUint8({ euint8: (await s.h.read.getProof([1n])).shown }), 0);
    });

    await it('exact edge: enough for 2 says 2, one cent short says 0', async () => {
      const s = await setup();
      await give(s, donor, 2999.99); await ask(s, 2);
      const read = async () => fhevm.helpers.decryptUint8({ euint8: (await s.h.read.getProof([1n])).shown, contractAddress: s.h.address, userAddress: at(org) });
      assert.equal(await read(), 0);
      await give(s, donor, 0.01); await next(); await ask(s, 2);
      assert.equal(await read(), 2);
    });

    await it('a gift from an empty wallet adds nothing', async () => {
      const s = await setup();
      await give(s, donor, 5_000_000);
      assert.equal(await pool(s), 0n);
      assert.equal(await bal(s, donor), usd(1_000_000));
    });
  });

  await describe('trying to take money', async () => {
    await it('when money is short nobody gets ahead by being first, and the money stays', async () => {
      const s = await setup();
      await give(s, donor, 1499);
      await pay(s);
      for (const w of [ana, ben, cy]) assert.equal(await bal(s, w), 0n);
      assert.equal(await pool(s), usd(1499));
    });

    await it('no double claim, no outsider claim, no second payday', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      const r = await pay(s, [ana]);
      await no(s.h.write.claim([1n, r], as(ana)), 'AlreadyClaimed');
      await no(s.h.write.claim([1n, r], as(boss)), 'NotMember');
      await no(s.h.write.openPayday([1n]), 'AlreadyOpened');
      await no(s.h.write.claim([1n, r + 1n], as(ana)), 'NotClaimable');
    });

    await it('one fund cannot spend another fund\'s money', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await s.h.write.createFund(['Fake', usd(500), WEEK, at(boss)], as(boss));
      await s.h.write.addFounders([2n, [at(boss)]], as(boss));
      await s.h.write.openFund([2n], as(boss));
      await next();
      const before = await bal(s, boss);
      await pay(s, [boss], 2n);
      await s.h.write.voteToEnd([2n], as(boss));
      assert.equal(await bal(s, boss), before);
      assert.equal(await pool(s), usd(9000));
    });

    await it('someone added today is not paid today and cannot vote today', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await change(s, false, [dee], [ana, ben]);
      const r = await pay(s);
      assert.equal(await pool(s), usd(7500));
      await no(s.h.write.claim([1n, r], as(dee)), 'NotMember');
      await no(s.h.write.voteToEnd([1n], as(dee)), 'NotMember');
      await next();
      await pay(s, [ana, ben, cy, dee]);
      assert.equal(await bal(s, dee), usd(500));
    });

    await it('removed before, after, and before ever being paid: the books still balance', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      const r = await pay(s, [ana]);
      await change(s, true, [ben], [ana, cy]);
      await s.h.write.claim([1n, r], as(ben)); // already set aside for him
      await change(s, false, [dee], [ana, cy]);
      await change(s, true, [dee], [ana, cy]);
      await next();
      await change(s, true, [cy], [ana, cy]);
      const r2 = await pay(s, [ana]);
      for (const w of [ben, cy, dee]) await no(s.h.write.claim([1n, r2], as(w)), 'NotMember');
      assert.equal(await pool(s), usd(7000));
      await no(s.h.write.propose([1n, false, [at(ben)]], as(ana)), 'AlreadyMember');
    });

    await it('uncollected pay returns to the fund after four periods, once', async () => {
      const s = await setup();
      await give(s, donor, 1500);
      const r = await pay(s, [ana]);
      await next(4); await no(s.h.write.sweep([1n, r]), 'TooSoon');
      await next(); await s.h.write.sweep([1n, r]);
      assert.equal(await pool(s), usd(1000));
      await no(s.h.write.sweep([1n, r]), 'NotClaimable');
      await no(s.h.write.claim([1n, r], as(ben)), 'NotClaimable');
    });

    await it('only the token can report a gift, and only the organiser runs the list', async () => {
      const s = await setup();
      const h = await s.h.read.poolOf([1n]);
      await no(s.h.write.onConfidentialTransferReceived([at(boss), at(boss), h, '0x'], as(boss)), 'OnlyToken');
      await no(s.h.write.propose([1n, false, [at(boss)]], as(boss)), 'NotMember');
      await no(ask(s, 1, boss), 'NotOrganiser');
      await no(s.h.write.publishRunway([1n], as(org)), 'NothingToPublish');
      await no(give(s, donor, 5, 99n), 'NoSuchFund');
    });
  });

  await describe('a crooked organiser', async () => {
    await it('cannot add fake wallets after the fund opens', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await no(s.h.write.addFounders([1n, [at(dee)]], as(org)), 'AlreadyOpen');
      await s.h.write.propose([1n, false, [at(dee)]], as(org)); // may suggest
      await no(s.h.write.vote([1n, 1n], as(org)), 'NotMember'); // but has no vote
      await s.h.write.vote([1n, 1n], as(ana)); // one of three is not enough
      assert.equal((await s.h.read.getMember([1n, at(dee)])).firstRound, 0n);
      await next();
      await pay(s);
      assert.equal(await pool(s), usd(7500));
    });

    await it('cannot take gifts before the list is locked, so every giver sees who gets paid', async () => {
      const s = await setup();
      await s.h.write.createFund(['Early', usd(500), WEEK, at(heir)], as(org));
      await no(s.h.write.openFund([2n], as(org)), 'NoMembers');
      await s.h.write.addFounders([2n, [at(ana)]], as(org));
      await no(give(s, donor, 5, 2n), 'NotOpen');
      await no(s.h.write.openPayday([2n]), 'NotOpen');
      await no(s.h.write.openFund([2n], as(boss)), 'NotOrganiser');
      await s.h.write.openFund([2n], as(org));
      await give(s, donor, 5, 2n);
      assert.equal(await pool(s, 2n), usd(5));
    });

    await it('cannot throw honest members out to be left alone with the money', async () => {
      const s = await setup([org, ana, ben, cy]); // the organiser is also a member here
      await s.h.write.propose([1n, true, sorted([ana, ben])], as(org));
      await s.h.write.vote([1n, 1n], as(cy)); // two of four is not more than half
      assert.equal((await s.h.read.getFund([1n])).memberCount, 4);
    });

    await it('two friends voting on many proposals never add up to a majority', async () => {
      const s = await setup([org, ana, ben, cy]);
      for (let i = 0; i < 3; i++) {
        await s.h.write.propose([1n, false, [at(dee)]], as(org));
        await s.h.write.vote([1n, BigInt(i + 1)], as(ana));
        await no(s.h.write.vote([1n, BigInt(i + 1)], as(ana)), 'AlreadyVoted');
      }
      assert.equal((await s.h.read.getMember([1n, at(dee)])).firstRound, 0n);
    });

    await it('votes from someone who was removed cannot be used later', async () => {
      const s = await setup([ana, ben, cy, org]);
      await s.h.write.propose([1n, false, [at(dee)]], as(org)); // 1 vote: org
      await change(s, true, [org], [ana, ben, cy]); // org is out
      await no(s.h.write.vote([1n, 1n], as(ana)), 'ProposalClosed');
      assert.equal((await s.h.read.getMember([1n, at(dee)])).firstRound, 0n);
    });

    await it('a new wallet cannot vote its friends in before its waiting period ends', async () => {
      const s = await setup();
      await change(s, false, [dee], [ana, ben]);
      await no(s.h.write.propose([1n, false, [at(boss)]], as(dee)), 'NotMember');
    });

    await it('the list can never be emptied, and lists with repeats are refused', async () => {
      const s = await setup();
      await no(s.h.write.propose([1n, true, sorted([ana, ben, cy])], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, false, [at(dee), at(dee)]], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, false, []], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, false, [zeroAddress]], as(ana)), 'BadList');
    });
  });

  await describe('settings and random runs', async () => {
    await it('refuses bad settings', async () => {
      const { h } = await setup();
      const bad = (a: any[]) => no(h.write.createFund(a, as(org)), 'BadSettings');
      await bad(['', usd(1), WEEK, at(heir)]); await bad(['x', 0n, WEEK, at(heir)]);
      await bad(['x', usd(1_000_001), WEEK, at(heir)]); await bad(['x', usd(1), 59, at(heir)]);
      await bad(['x', usd(1), WEEK, zeroAddress]); await bad(['x', usd(1), WEEK, h.address]);
    });

    await it('biggest allowed fund cannot overflow a runway check', () => {
      assert.ok(usd(1_000_000) * 10_000n * 255n < 2n ** 64n);
    });

    await it('200 random steps: every dollar is always accounted for', async () => {
      const s = await setup([ana, ben, cy, dee]);
      const all = [ana, ben, cy, dee];
      let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      let given = 0n; const got = new Map(all.map((w) => [w, 0n])); let model = 0n;
      const set = new Map<bigint, { share: bigint; claims: Set<any>; swept: boolean }>();
      for (let i = 0; i < 200; i++) {
        const r = await s.h.read.round([1n]); const k = rnd(10);
        if (k < 3) { const a = rnd(3000); await give(s, donor, a); given += usd(a); model += usd(a); }
        else if (k < 5 && !set.has(r)) {
          await s.h.write.openPayday([1n]); const full = model >= usd(2000);
          if (full) model -= usd(2000); set.set(r, { share: full ? usd(500) : 0n, claims: new Set(), swept: false });
        } else if (k < 8 && set.size) {
          const rs = [...set.keys()]; const q = rs[rnd(rs.length)]; const p = set.get(q)!; const w = all[rnd(4)];
          if (!p.swept && !p.claims.has(w)) { await s.h.write.claim([1n, q], as(w)); p.claims.add(w); got.set(w, got.get(w)! + p.share); }
        } else if (k === 8) await next();
        else for (const [q, p] of set) if (!p.swept && r > q + 4n) { await s.h.write.sweep([1n, q]); p.swept = true; model += p.share * BigInt(4 - p.claims.size); break; }
        assert.equal(await pool(s), model);
      }
      // Read straight from the test database: this run lasts longer than a one-year reading permit.
      for (const w of all) if (got.get(w)! > 0n)
        assert.equal(await fhevm.cleartextDb.readUint64({ euint64: await s.t.read.confidentialBalanceOf([at(w)]) }), got.get(w));
      const aside = [...set.values()].filter((p) => !p.swept).reduce((x, p) => x + p.share * BigInt(4 - p.claims.size), 0n);
      assert.equal(model + aside + [...got.values()].reduce((a, b) => a + b, 0n), given);
    });

    await it('prints what each action costs', async () => {
      const s = await setup(); const g = async (n: string, tx: any) => console.log('gas', n, (await pub.getTransactionReceipt({ hash: await tx })).gasUsed);
      await g('give', give(s, donor, 9000)); const r = await s.h.read.round([1n]);
      await g('openPayday', s.h.write.openPayday([1n])); await g('claim', s.h.write.claim([1n, r], as(ana)));
      await g('checkRunway', ask(s, 2));
    });
  });
});
