import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { network } from 'hardhat';
import { encodeAbiParameters, parseUnits, zeroAddress } from 'viem';

const usd = (n: number) => parseUnits(String(n), 6);
const WEEK = 7 * 86400;
const K = { Invite: 0, Remove: 1, Start: 2, Stop: 3, End: 4 };

void describe('Holdout', () => {
  // Every test gets a new chain, so one test's clock can never affect another.
  let fhevm: any, viem: any, networkHelpers: any, pub: any;
  let org: any, ana: any, ben: any, cy: any, donor: any, boss: any, eve: any, dee: any;
  beforeEach(async () => {
    ({ fhevm, viem, networkHelpers } = (await network.create()) as any);
    pub = await viem.getPublicClient();
    [org, ana, ben, cy, donor, boss, eve, dee] = await viem.getWalletClients();
  });
  const at = (w: any) => w.account.address as `0x${string}`;
  const as = (w: any) => ({ account: w.account });

  const next = async (n = 1) => networkHelpers.time.increase(n * WEEK);
  const no = (p: Promise<unknown>, name: string) =>
    assert.rejects(p, (e: any) => { const t = String(e?.message) + String(e?.details); assert.match(t, new RegExp(name)); return true; });

  const sorted = (ws: any[]) => ws.map(at).sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  /** Members decide together: the first proposes, the others vote until it passes. */
  const decide = async ({ h }: any, kind: number, who: any[], voters: any[]) => {
    await h.write.propose([1n, kind, sorted(who)], as(voters[0]));
    const pid = await h.read.proposalCount([1n]);
    for (const w of voters.slice(1)) if (!(await h.read.getProposal([1n, pid])).done) await h.write.vote([1n, pid], as(w));
    assert.equal((await h.read.getProposal([1n, pid])).done, true);
  };
  const add = async (s: any, w: any, voters: any[]) => { await decide(s, K.Invite, [w], voters); await s.h.write.join([1n], as(w)); };
  const settle = async ({ h }: any, caller = boss) => {
    const handles = [await h.read.poolOf([1n]), await h.read.totalOf([1n])];
    const [left, given] = await Promise.all(handles.map((x) => fhevm.helpers.decryptPublicUint64({ euint64: x })));
    const res = await fhevm.client.decryptPublicValuesWithSignatures({ encryptedValues: handles });
    await h.write.settle([1n, left, given, res.checkSignaturesArgs.decryptionProof], as(caller));
    return { left, given, proof: res.checkSignaturesArgs.decryptionProof };
  };

  /** Fund 1 with three members, already past their waiting period. */
  const setup = async (members = [ana, ben, cy], fight = true) => {
    const t = await viem.deployContract('PlayUSD');
    const h = await viem.deployContract('Holdout', [t.address, 86400, 3 * 86400]);
    for (const w of [donor, boss, eve]) await t.write.mint([at(w), usd(1_000_000)]);
    await h.write.createFund(['Dock workers', usd(500), WEEK], as(org));
    await h.write.inviteFounders([1n, sorted(members)], as(org));
    for (const w of members) await h.write.join([1n], as(w));
    await h.write.openFund([1n], as(org));
    await next();
    if (fight) { await decide({ h }, K.Start, [], members); await next(); }
    return { t, h };
  };
  const give = async ({ t, h }: any, w: any, amount: number, id = 1n, hold = false) => {
    const e = await fhevm.helpers.encryptUint64({ value: usd(amount), contractAddress: t.address, userAddress: at(w) });
    return t.write.confidentialTransferAndCall(
      [h.address, e.externalEuint64, e.inputProof, encodeAbiParameters([{ type: 'uint256' }, { type: 'bool' }], [id, hold])], as(w));
  };
  const hold = (s: any, w: any, amount: number) => give(s, w, amount, 1n, true);
  const release = async ({ h }: any, w: any, amount: number) => {
    const e = await fhevm.helpers.encryptUint64({ value: usd(amount), contractAddress: h.address, userAddress: at(w) });
    return h.write.release([1n, e.externalEuint64, e.inputProof], as(w));
  };
  const held = async ({ h }: any, w: any) =>
    fhevm.helpers.decryptUint64({ euint64: await h.read.heldBy([1n, at(w)]), contractAddress: h.address, userAddress: at(w) });
  const bal = async ({ t }: any, w: any) =>
    fhevm.helpers.decryptUint64({ euint64: await t.read.confidentialBalanceOf([at(w)]), contractAddress: t.address, userAddress: at(w) });
  const pool = async ({ h }: any, id = 1n) => fhevm.cleartextDb.readUint64({ euint64: await h.read.poolOf([id]) });
  const pay = async ({ h }: any, who = [ana, ben, cy], id = 1n) => {
    const r = await h.read.round([id]);
    await h.write.runPayday([id]);
    for (const w of who) await h.write.claim([id, r], as(w));
    return r;
  };
  const covered = async ({ h }: any, w: any, r: bigint) =>
    fhevm.helpers.decryptBool({ ebool: (await h.read.getPayday([1n, r])).covered, contractAddress: h.address, userAddress: at(w) });
  const ask = async ({ h }: any, n: number, w = org) => {
    const e = await fhevm.helpers.encryptUint8({ value: n, contractAddress: h.address, userAddress: at(w) });
    return h.write.checkRunway([1n, e.externalEuint8, e.inputProof], as(w));
  };

  describe('normal life of a fund', () => {
    it('takes gifts, pays everyone the same, warns members before it runs out', async () => {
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

    it('a giver can read their own total and nobody else can', async () => {
      const s = await setup();
      await give(s, donor, 100); await give(s, donor, 50);
      const g = await s.h.read.givenBy([1n, at(donor)]);
      const q = { euint64: g, contractAddress: s.h.address };
      assert.equal(await fhevm.helpers.decryptUint64({ ...q, userAddress: at(donor) }), usd(150));
      for (const w of [org, ana, boss]) await assert.rejects(fhevm.helpers.decryptUint64({ ...q, userAddress: at(w) }));
    });

    it('ending takes more than half, and what is left goes back to the givers fairly', async () => {
      const s = await setup();
      await give(s, donor, 3000); await give(s, eve, 1000);
      await pay(s); // 1500 spent, 2500 left of 4000
      const [d, e] = [await bal(s, donor), await bal(s, eve)];
      await s.h.write.propose([1n, K.End, []], as(ana));
      assert.equal((await s.h.read.getFund([1n])).ended, false);
      await s.h.write.vote([1n, await s.h.read.proposalCount([1n])], as(ben));
      assert.equal((await s.h.read.getFund([1n])).ended, true);
      await no(s.h.write.refund([1n], as(donor)), 'NotEnded');
      const { left, given, proof } = await settle(s);
      assert.deepEqual([left, given], [usd(2500), usd(4000)]);
      await no(s.h.write.settle([1n, left, given, proof], as(boss)), 'NotEnded');
      await s.h.write.refund([1n], as(donor)); await s.h.write.refund([1n], as(eve));
      assert.equal((await bal(s, donor)) - d, usd(1875));
      assert.equal((await bal(s, eve)) - e, usd(625));
      await no(s.h.write.refund([1n], as(donor)), 'NothingToRefund');
      await no(s.h.write.refund([1n], as(org)), 'NothingToRefund');
      await no(give(s, donor, 5), 'Ended');
      await no(s.h.write.runPayday([1n]), 'Ended');
    });

    it('pay already set aside can still be collected after the fund ends', async () => {
      const s = await setup();
      await give(s, donor, 1500);
      const r = await pay(s, [ana]);
      await decide(s, K.End, [], [ana, ben]);
      await settle(s);
      await s.h.write.claim([1n, r], as(cy));
      assert.equal(await bal(s, cy), usd(500));
    });
  });

  describe('the member list', () => {
    it('lists everyone invited once, even when invited again or removed', async () => {
      const s = await setup();
      const list = async () => (await s.h.read.peopleOf([1n])).map((a: string) => a.toLowerCase());
      assert.deepEqual(await list(), sorted([ana, ben, cy]).map((a: string) => a.toLowerCase()));
      await decide(s, K.Invite, [dee], [ana, ben, cy]);
      await decide(s, K.Invite, [dee], [ana, ben, cy]); // asked twice before answering
      assert.equal((await list()).length, 4);
      await decide(s, K.Remove, [cy], [ana, ben]);
      assert.equal((await list()).length, 4);
      assert.notEqual((await s.h.read.getMember([1n, at(cy)])).lastRound, 0n);
      assert.deepEqual(await s.h.read.peopleOf([2n]), []);
    });
  });

  it('says who can still collect, without saying how much', async () => {
    const s = await setup();
    await give(s, donor, 1500);
    const r = await s.h.read.round([1n]);
    const can = (w: any) => s.h.read.canClaim([1n, r, at(w)]);
    assert.equal(await can(ana), false); // not opened yet
    await s.h.write.runPayday([1n]);
    assert.deepEqual([await can(ana), await can(boss)], [true, false]);
    await s.h.write.claim([1n, r], as(ana));
    assert.deepEqual([await can(ana), await can(ben)], [false, true]);
  });

  describe('trying to count the money', () => {
    it('nobody can open the amount left: public, boss, member, organiser, giver', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await pay(s);
      const h = await s.h.read.poolOf([1n]);
      await assert.rejects(fhevm.helpers.decryptPublicUint64({ euint64: h }));
      for (const w of [boss, ana, org, donor])
        await assert.rejects(fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.h.address, userAddress: at(w) }));
    });

    it('the members-only answer is closed to outsiders, the organiser, and members who did not collect', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      const r = await pay(s, [ana]);
      assert.equal(await covered(s, ana, r), true);
      for (const w of [boss, org, ben]) await assert.rejects(covered(s, w, r));
    });

    it('a runway "no" stays private, and the number asked is never in the open', async () => {
      const s = await setup();
      await give(s, donor, 3000); // two periods
      await ask(s, 3);
      const p = await s.h.read.getProof([1n]);
      const q = { euint8: p.shown, contractAddress: s.h.address };
      assert.equal(await fhevm.helpers.decryptUint8({ ...q, userAddress: at(org) }), 0);
      await assert.rejects(fhevm.helpers.decryptPublicUint8({ euint8: p.shown }));
      await assert.rejects(fhevm.helpers.decryptUint8({ ...q, userAddress: at(boss) }));
    });

    it('the organiser gets one question per period, so cannot search for the total', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await ask(s, 2); await no(ask(s, 1), 'OncePerPeriod');
      await next(); await ask(s, 1);
    });

    it('a member spy only learns the end is near one payday before it', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      let weeks = 0;
      for (;;) { const r = await pay(s); weeks++; if (!(await covered(s, cy, r))) break; await next(); }
      assert.equal(weeks, 6);
    });
  });

  describe('trying to lie about strength', () => {
    it('a true claim can be published and written onchain with a signature check', async () => {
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

    it('an answer from richer days cannot be published later', async () => {
      const s = await setup();
      await give(s, donor, 15000); await ask(s, 10);
      await next();
      await no(s.h.write.publishRunway([1n], as(org)), 'NothingToPublish');
    });

    it('final totals cannot be faked', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await decide(s, K.End, [], [ana, ben]);
      const good = await fhevm.client.decryptPublicValuesWithSignatures({ encryptedValues: [await s.h.read.poolOf([1n]), await s.h.read.totalOf([1n])] });
      await assert.rejects(s.h.write.settle([1n, usd(9000), usd(3000), good.checkSignaturesArgs.decryptionProof], as(boss)));
    });

    it('publishing a false claim shows zero', async () => {
      const s = await setup();
      await give(s, donor, 3000);
      await ask(s, 40); await s.h.write.publishRunway([1n], as(org));
      assert.equal(await fhevm.helpers.decryptPublicUint8({ euint8: (await s.h.read.getProof([1n])).shown }), 0);
    });

    it('exact edge: enough for 2 says 2, one cent short says 0', async () => {
      const s = await setup();
      await give(s, donor, 2999.99); await ask(s, 2);
      const read = async () => fhevm.helpers.decryptUint8({ euint8: (await s.h.read.getProof([1n])).shown, contractAddress: s.h.address, userAddress: at(org) });
      assert.equal(await read(), 0);
      await give(s, donor, 0.01); await next(); await ask(s, 2);
      assert.equal(await read(), 2);
    });

    it('a gift from an empty wallet adds nothing', async () => {
      const s = await setup();
      await give(s, donor, 5_000_000);
      assert.equal(await pool(s), 0n);
      assert.equal(await bal(s, donor), usd(1_000_000));
    });
  });

  describe('trying to take money', () => {
    it('when money is short nobody gets ahead by being first, and the money stays', async () => {
      const s = await setup();
      await give(s, donor, 1499);
      await pay(s);
      for (const w of [ana, ben, cy]) assert.equal(await bal(s, w), 0n);
      assert.equal(await pool(s), usd(1499));
    });

    it('no double claim, no outsider claim, no second payday', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      const r = await pay(s, [ana]);
      await no(s.h.write.claim([1n, r], as(ana)), 'AlreadyClaimed');
      await no(s.h.write.claim([1n, r], as(boss)), 'NotMember');
      await s.h.write.runPayday([1n]); // running it again moves nothing
      assert.equal(await pool(s), usd(7500));
      await s.h.write.claim([1n, r], as(ana)); // allowed after a rerun, but what is owed is zero
      assert.equal(await bal(s, ana), usd(500));
      for (const w of [ben, cy]) await s.h.write.claim([1n, r], as(w)); // and the others still get theirs
      for (const w of [ben, cy]) assert.equal(await bal(s, w), usd(500));
      await no(s.h.write.claim([1n, r + 1n], as(ana)), 'NotClaimable');
    });

    it('one fund cannot spend another fund\'s money', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await s.h.write.createFund(['Fake', usd(500), WEEK], as(boss));
      await s.h.write.inviteFounders([2n, [at(boss)]], as(boss));
      await s.h.write.join([2n], as(boss));
      await s.h.write.openFund([2n], as(boss));
      await next();
      const before = await bal(s, boss);
      await s.h.write.propose([2n, K.Start, []], as(boss));
      await next();
      await pay(s, [boss], 2n);
      await s.h.write.propose([2n, K.End, []], as(boss));
      assert.equal(await bal(s, boss), before);
      assert.equal(await pool(s), usd(9000));
    });

    it('someone added today is not paid today and cannot vote today', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await add(s, dee, [ana, ben]);
      const r = await pay(s);
      assert.equal(await pool(s), usd(7500));
      await no(s.h.write.claim([1n, r], as(dee)), 'NotMember');
      await no(s.h.write.propose([1n, K.End, []], as(dee)), 'NotMember');
      await next();
      await pay(s, [ana, ben, cy, dee]);
      assert.equal(await bal(s, dee), usd(500));
    });

    it('removed before, after, and before ever being paid: the books still balance', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      const r = await pay(s, [ana]);
      await decide(s, K.Remove, [ben], [ana, cy]);
      await s.h.write.claim([1n, r], as(ben)); // already set aside for him
      await add(s, dee, [ana, cy]);
      await decide(s, K.Remove, [dee], [ana, cy]);
      await next();
      await decide(s, K.Remove, [cy], [ana, cy]);
      const r2 = await pay(s, [ana]);
      for (const w of [ben, cy, dee]) await no(s.h.write.claim([1n, r2], as(w)), 'NotMember');
      assert.equal(await pool(s), usd(7000));
      await no(s.h.write.propose([1n, K.Invite, [at(ben)]], as(ana)), 'AlreadyMember');
    });

    it('uncollected pay returns to the fund after four periods, once', async () => {
      const s = await setup();
      await give(s, donor, 1500);
      const r = await pay(s, [ana]);
      await next(4); await no(s.h.write.sweep([1n, r]), 'TooSoon');
      await next(); await s.h.write.sweep([1n, r]);
      assert.equal(await pool(s), usd(1000));
      await no(s.h.write.sweep([1n, r]), 'NotClaimable');
      await no(s.h.write.claim([1n, r], as(ben)), 'NotClaimable');
    });

    it('only the token can report a gift, and only the organiser runs the list', async () => {
      const s = await setup();
      const h = await s.h.read.poolOf([1n]);
      await no(s.h.write.onConfidentialTransferReceived([at(boss), at(boss), h, '0x'], as(boss)), 'OnlyToken');
      await no(s.h.write.propose([1n, K.Invite, [at(boss)]], as(boss)), 'NotMember');
      await no(ask(s, 1, boss), 'NotOrganiser');
      await no(s.h.write.publishRunway([1n], as(org)), 'NothingToPublish');
      await no(give(s, donor, 5, 99n), 'NoSuchFund');
    });
  });

  describe('a crooked organiser', () => {
    it('cannot add fake wallets after the fund opens', async () => {
      const s = await setup();
      await give(s, donor, 9000);
      await no(s.h.write.inviteFounders([1n, [at(dee)]], as(org)), 'AlreadyOpen');
      await s.h.write.propose([1n, K.Invite, [at(dee)]], as(org)); // may suggest
      const pid = await s.h.read.proposalCount([1n]);
      await no(s.h.write.vote([1n, pid], as(org)), 'NotMember'); // but has no vote
      await s.h.write.vote([1n, pid], as(ana)); // one of three is not enough
      await no(s.h.write.join([1n], as(dee)), 'NotInvited');
      await pay(s);
      assert.equal(await pool(s), usd(7500));
    });

    it('cannot keep a founder invitation in his pocket and use it after gifts arrive', async () => {
      const s = await setup();
      await s.h.write.createFund(['Pocket', usd(500), WEEK], as(org));
      await s.h.write.inviteFounders([2n, sorted([ana, dee])], as(org));
      await s.h.write.join([2n], as(ana));
      await s.h.write.openFund([2n], as(org));
      await no(s.h.write.join([2n], as(dee)), 'NotInvited');
    });

    it('cannot show off a wallet that never agreed to join', async () => {
      const s = await setup();
      await s.h.write.createFund(['Decor', usd(500), WEEK], as(org));
      await s.h.write.inviteFounders([2n, [at(ana)]], as(org));
      await no(s.h.write.openFund([2n], as(org)), 'NoMembers');
      assert.equal((await s.h.read.getFund([2n])).memberCount, 0);
      await no(s.h.write.join([2n], as(boss)), 'NotInvited');
    });

    it('cannot take gifts before the list is locked', async () => {
      const s = await setup();
      await s.h.write.createFund(['Early', usd(500), WEEK], as(org));
      await s.h.write.inviteFounders([2n, [at(ana)]], as(org));
      await s.h.write.join([2n], as(ana));
      await no(give(s, donor, 5, 2n), 'NotOpen');
      await no(s.h.write.openFund([2n], as(boss)), 'NotOrganiser');
      await s.h.write.openFund([2n], as(org));
      await give(s, donor, 5, 2n);
      assert.equal(await pool(s, 2n), usd(5));
    });

    it('cannot throw honest members out to be left alone with the money', async () => {
      const s = await setup([org, ana, ben, cy]); // the organiser is also a member here
      await s.h.write.propose([1n, K.Remove, sorted([ana, ben])], as(org));
      await s.h.write.vote([1n, await s.h.read.proposalCount([1n])], as(cy)); // two of four is not more than half
      assert.equal((await s.h.read.getFund([1n])).memberCount, 4);
    });

    it('FAKE GROUP: ending the fund gives them nothing, the giver gets the money back', async () => {
      const s = await setup([org, ana, ben, cy], false); // pretend all four belong to one thief
      await give(s, donor, 9000);
      const before = await bal(s, donor);
      await decide(s, K.End, [], [org, ana, ben]);
      await settle(s, donor);
      for (const w of [org, ana, ben, cy]) await no(s.h.write.refund([1n], as(w)), 'NothingToRefund');
      await s.h.write.refund([1n], as(donor));
      assert.equal((await bal(s, donor)) - before, usd(9000));
    });
  });

  describe('a group that is fake from day one', () => {
    it('must warn everyone before it can touch a cent, and givers leave with everything', async () => {
      const s = await setup([org, ana, ben, cy], false); // all four wallets belong to one thief
      const start = [await bal(s, donor), await bal(s, eve)];
      await give(s, donor, 5000); await give(s, donor, 1000); await give(s, eve, 3000);
      await decide(s, K.Start, [], [org, ana, ben]);
      await no(s.h.write.runPayday([1n], as(org)), 'NotFighting');
      await s.h.write.takeBack([1n], as(donor)); await s.h.write.takeBack([1n], as(eve));
      assert.deepEqual([await bal(s, donor), await bal(s, eve)], start);
      await next();
      await pay(s, [org, ana, ben, cy]);
      for (const w of [org, ana, ben, cy]) assert.equal(await bal(s, w), 0n);
    });

    it('nobody can take back twice, take back for free, or take back after the fight begins', async () => {
      const s = await setup([ana, ben, cy], false);
      await give(s, donor, 9000); await give(s, eve, 3000);
      await s.h.write.takeBack([1n], as(donor));
      await no(s.h.write.takeBack([1n], as(donor)), 'NothingToRefund');
      await no(s.h.write.takeBack([1n], as(boss)), 'NothingToRefund');
      assert.equal(await pool(s), usd(3000));
      await give(s, donor, 100); await s.h.write.takeBack([1n], as(donor)); // giving again works
      assert.equal(await pool(s), usd(3000));
      await decide(s, K.Start, [], [ana, ben]); await next();
      await no(s.h.write.takeBack([1n], as(eve)), 'AlreadyLocked');
      await pay(s); assert.equal(await pool(s), usd(1500));
    });

    it('calling the fight off during the notice does not use up the warning', async () => {
      const s = await setup([ana, ben, cy], false);
      await give(s, donor, 9000);
      await decide(s, K.Start, [], [ana, ben]); await decide(s, K.Stop, [], [ana, ben]);
      await next(3);
      await decide(s, K.Start, [], [ana, ben]);
      await no(s.h.write.runPayday([1n]), 'NotFighting');
      await s.h.write.takeBack([1n], as(donor));
      assert.equal(await pool(s), 0n);
    });

    it('stopping after a real start does not reopen the exit', async () => {
      const s = await setup();
      await give(s, donor, 9000); await pay(s);
      await decide(s, K.Stop, [], [ana, ben]);
      await no(s.h.write.takeBack([1n], as(donor)), 'AlreadyLocked');
    });

    it('a rich enemy cannot make the group boast and then pull the money out', async () => {
      const s = await setup([ana, ben, cy], false);
      await give(s, boss, 100_000);
      await no(ask(s, 50), 'NotLocked');
      await decide(s, K.Start, [], [ana, ben]);
      await no(ask(s, 50), 'NotLocked');
      await next(); await ask(s, 50);
      await no(s.h.write.takeBack([1n], as(boss)), 'AlreadyLocked');
    });

    it('a short period still gives at least three days of notice', async () => {
      const s = await setup();
      await s.h.write.createFund(['Fast', usd(500), 86400], as(boss));
      await s.h.write.inviteFounders([2n, [at(boss)]], as(boss));
      await s.h.write.join([2n], as(boss)); await s.h.write.openFund([2n], as(boss));
      await networkHelpers.time.increase(86400);
      await give(s, donor, 5000, 2n);
      await s.h.write.propose([2n, K.Start, []], as(boss));
      await networkHelpers.time.increase(2 * 86400);
      await no(s.h.write.runPayday([2n]), 'NotFighting');
      await s.h.write.takeBack([2n], as(donor));
      assert.equal(await pool(s, 2n), 0n);
    });
  });

  describe('a giver who holds the money back', () => {
    it('SLEEPING GIVER: ignores every warning, and the fake group still gets nothing', async () => {
      const s = await setup([org, ana, ben, cy], false); // all four wallets belong to one thief
      const before = await bal(s, donor);
      await hold(s, donor, 9000);
      await decide(s, K.Start, [], [org, ana, ben]);
      for (let i = 0; i < 6; i++) { await next(); await pay(s, [org, ana, ben, cy]); }
      for (const w of [org, ana, ben, cy]) assert.equal(await bal(s, w), 0n);
      await decide(s, K.End, [], [org, ana, ben]);
      await s.h.write.takeHeld([1n], as(donor)); // wakes up after it is all over
      assert.equal(await bal(s, donor), before);
    });

    it('LATE GIVER: joins mid-fight, releases a little, sees it is fake, keeps the rest', async () => {
      const s = await setup();
      const before = await bal(s, donor);
      await hold(s, donor, 9000);
      await release(s, donor, 1500);
      assert.equal(await held(s, donor), usd(7500)); assert.equal(await pool(s), usd(1500));
      await pay(s);
      await s.h.write.takeHeld([1n], as(donor));
      assert.equal(before - (await bal(s, donor)), usd(1500));
    });

    it('cannot release more than is held, take it twice, or touch another giver\'s pocket', async () => {
      const s = await setup();
      await hold(s, donor, 100); await hold(s, eve, 500);
      await release(s, donor, 101);
      assert.equal(await pool(s), 0n); assert.equal(await held(s, donor), usd(100));
      await release(s, donor, 100); await release(s, donor, 1);
      assert.equal(await pool(s), usd(100));
      await s.h.write.takeHeld([1n], as(donor)); // empty pocket: moves zero
      await no(s.h.write.takeHeld([1n], as(donor)), 'NothingToRefund');
      await no(s.h.write.takeHeld([1n], as(boss)), 'NothingToRefund');
      await no(release(s, boss, 5), 'NothingToRefund');
      assert.equal(await held(s, eve), usd(500));
      const h = await s.h.read.heldBy([1n, at(eve)]);
      for (const w of [org, ana, boss]) await assert.rejects(fhevm.helpers.decryptUint64({ euint64: h, contractAddress: s.h.address, userAddress: at(w) }));
    });

    it('held money never counts as strength, never pays anyone, and is not in the final split', async () => {
      const s = await setup();
      await give(s, eve, 1500); await hold(s, boss, 100_000);
      await ask(s, 50);
      assert.equal(await fhevm.helpers.decryptUint8({ euint8: (await s.h.read.getProof([1n])).shown, contractAddress: s.h.address, userAddress: at(org) }), 0);
      await decide(s, K.End, [], [ana, ben]);
      const { left, given } = await settle(s);
      assert.deepEqual([left, given], [usd(1500), usd(1500)]);
      await no(release(s, boss, 5), 'Ended');
      const b = await bal(s, boss); await s.h.write.takeHeld([1n], as(boss));
      assert.equal((await bal(s, boss)) - b, usd(100_000));
    });

    it('released money follows the normal rules: exit during the notice, fair refund at the end', async () => {
      const s = await setup([ana, ben, cy], false);
      const before = await bal(s, donor);
      await hold(s, donor, 3000); await release(s, donor, 1000);
      await s.h.write.takeBack([1n], as(donor)); await s.h.write.takeHeld([1n], as(donor));
      assert.equal(await bal(s, donor), before);
      assert.equal(await pool(s), 0n);
    });
  });

  describe('a clever enemy', () => {
    it('cannot drain the savings by running paydays before the fight starts', async () => {
      const s = await setup([ana, ben, cy], false);
      await give(s, donor, 9000);
      await no(s.h.write.runPayday([1n], as(boss)), 'NotFighting');
      await next(20); await no(s.h.write.runPayday([1n], as(boss)), 'NotFighting');
      await decide(s, K.Start, [], [ana, ben]);
      await no(s.h.write.runPayday([1n], as(boss)), 'NotFighting'); // notice first
      await next();
      await pay(s);
      await decide(s, K.Stop, [], [ana, ben]);
      await next(); await no(s.h.write.runPayday([1n], as(boss)), 'NotFighting');
      assert.equal(await pool(s), usd(7500));
    });

    it('cannot waste a week by running the payday while the fund is a dollar short', async () => {
      const s = await setup();
      await give(s, donor, 1499);
      const r = await s.h.read.round([1n]);
      await s.h.write.runPayday([1n], as(boss));
      await s.h.write.claim([1n, r], as(ana));
      assert.equal(await bal(s, ana), 0n);
      await give(s, eve, 1);
      await s.h.write.runPayday([1n]);
      for (const w of [ana, ben, cy]) { await s.h.write.claim([1n, r], as(w)); assert.equal(await bal(s, w), usd(500)); }
      await s.h.write.runPayday([1n]);
      await s.h.write.claim([1n, r], as(ana));
      assert.equal(await bal(s, ana), usd(500));
      assert.equal(await pool(s), 0n);
    });

    it('cannot use retries and small gifts to count the money', async () => {
      const s = await setup();
      await give(s, donor, 2900);
      const r = await pay(s, [cy]); // cy is a spy. 1400 left, next week not covered
      assert.equal(await covered(s, cy, r), false);
      await give(s, boss, 100); await s.h.write.runPayday([1n]);
      assert.equal(await covered(s, cy, r), false); // still last answer, although 1500 is now there
      assert.equal(await pool(s), usd(1500));
    });

    it('a late giver can never take out more than they gave', async () => {
      const s = await setup();
      await give(s, donor, 3000); await pay(s);
      await give(s, boss, 100_000);
      const before = await bal(s, boss);
      await decide(s, K.End, [], [ana, ben]); await settle(s);
      await s.h.write.refund([1n], as(boss));
      const back = (await bal(s, boss)) - before;
      assert.ok(back < usd(100_000), String(back));
    });
  });

  describe('votes', () => {
    it('two friends voting on many proposals never add up to a majority', async () => {
      const s = await setup([org, ana, ben, cy]);
      for (let i = 0; i < 3; i++) {
        await s.h.write.propose([1n, K.Invite, [at(dee)]], as(org));
        const pid = await s.h.read.proposalCount([1n]);
        await s.h.write.vote([1n, pid], as(ana));
        await no(s.h.write.vote([1n, pid], as(ana)), 'AlreadyVoted');
      }
      await no(s.h.write.join([1n], as(dee)), 'NotInvited');
    });

    it('votes from someone who was removed cannot be used later', async () => {
      const s = await setup([ana, ben, cy, org]);
      await s.h.write.propose([1n, K.Invite, [at(dee)]], as(org));
      const pid = await s.h.read.proposalCount([1n]);
      await decide(s, K.Remove, [org], [ana, ben, cy]);
      await no(s.h.write.vote([1n, pid], as(ana)), 'ProposalClosed');
    });

    it('old proposals and old invitations expire', async () => {
      const s = await setup();
      await s.h.write.propose([1n, K.End, []], as(ana));
      const pid = await s.h.read.proposalCount([1n]);
      await decide(s, K.Invite, [dee], [ana, ben]);
      await next(5);
      await no(s.h.write.vote([1n, pid], as(ben)), 'ProposalClosed');
      await no(s.h.write.join([1n], as(dee)), 'NotInvited');
    });

    it('a new wallet cannot vote its friends in before its waiting period ends', async () => {
      const s = await setup();
      await add(s, dee, [ana, ben]);
      await no(s.h.write.propose([1n, K.Invite, [at(boss)]], as(dee)), 'NotMember');
    });

    it('the list can never be emptied, and bad lists are refused', async () => {
      const s = await setup();
      await no(s.h.write.propose([1n, K.Remove, sorted([ana, ben, cy])], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, K.Invite, [at(dee), at(dee)]], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, K.Invite, []], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, K.Invite, [zeroAddress]], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, K.End, [at(dee)]], as(ana)), 'BadList');
      await no(s.h.write.propose([1n, K.Start, []], as(ana)), 'ProposalClosed');
    });
  });

  describe('money can never be stuck in a running fund', () => {
    it('if every member disappears for 180 days, anyone can end it and givers are refunded', async () => {
      const s = await setup([ana, ben, cy], false);
      await give(s, donor, 9000);
      const day = 86400;
      await networkHelpers.time.increase(170 * day);
      await no(s.h.write.endAbandoned([1n], as(donor)), 'TooSoon');
      await s.h.write.checkIn([1n], as(cy)); // one tap keeps it alive
      await no(s.h.write.checkIn([1n], as(boss)), 'NotMember');
      await networkHelpers.time.increase(170 * day);
      await no(s.h.write.endAbandoned([1n], as(boss)), 'TooSoon');
      await networkHelpers.time.increase(11 * day);
      await s.h.write.endAbandoned([1n], as(donor));
      await settle(s, donor);
      await s.h.write.refund([1n], as(donor));
      assert.equal(await fhevm.cleartextDb.readUint64({ euint64: await s.t.read.confidentialBalanceOf([at(donor)]) }), usd(1_000_000));
    });
  });

  describe('settings and random runs', () => {
    it('refuses bad settings', async () => {
      const { h } = await setup();
      const bad = (a: any[]) => no(h.write.createFund(a, as(org)), 'BadSettings');
      await bad(['', usd(1), WEEK]); await bad(['x', 0n, WEEK]);
      await bad(['x', usd(1_000_001), WEEK]); await bad(['x', usd(1), 86399]); await bad(['x', usd(1), 32 * 86400]);
    });

    it('biggest allowed fund cannot overflow a runway check', () => {
      assert.ok(usd(1_000_000) * 10_000n * 255n < 2n ** 64n);
    });

    it('200 random steps: every dollar is always accounted for', async () => {
      const s = await setup([ana, ben, cy, dee]);
      const all = [ana, ben, cy, dee];
      let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      let given = 0n; const got = new Map(all.map((w) => [w, 0n])); let model = 0n;
      const set = new Map<bigint, { share: bigint; claims: Set<any>; swept: boolean }>();
      for (let i = 0; i < 200; i++) {
        const r = await s.h.read.round([1n]); const k = rnd(10);
        if (k < 3) { const a = rnd(3000); await give(s, donor, a); given += usd(a); model += usd(a); }
        else if (k < 5 && !set.has(r)) {
          await s.h.write.runPayday([1n]); const full = model >= usd(2000);
          if (full) model -= usd(2000); set.set(r, { share: full ? usd(500) : 0n, claims: new Set(), swept: false });
        } else if (k < 5) { // rerun this period's payday
          const p = set.get(r)!; await s.h.write.runPayday([1n]);
          if (p.share === 0n && model >= usd(2000)) { model -= usd(2000); p.share = usd(500); p.claims.clear(); }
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

    it('prints what each action costs', async () => {
      const s = await setup(); const g = async (n: string, tx: any) => console.log('gas', n, (await pub.getTransactionReceipt({ hash: await tx })).gasUsed);
      await g('give', give(s, donor, 9000)); const r = await s.h.read.round([1n]);
      await g('runPayday', s.h.write.runPayday([1n])); await g('claim', s.h.write.claim([1n, r], as(ana)));
      await g('checkRunway', ask(s, 2));
    });
  });
});
