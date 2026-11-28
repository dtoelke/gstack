/**
 * The owner approval that replaces /ship's pre-landing review over the review ceiling (docs/ship-policy.md#oversize-approval):
 * without it an over-ceiling pass still refuses (REVIEW_DIFF_TOO_LARGE); `gstack-review-dispatch oversize` approves only
 * over the ceiling and refuses a missing or empty record; `gstack-ship-receipt write --oversize-approval` records the text
 * word for word and lets the receipt past the targeted check no reader ran for.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { EXIT } from '../lib/headless-artifacts';
import { REVIEW_DIFF_MAX_BYTES } from '../lib/review-exclude';
import { extractReceipt } from '../lib/ship-receipt';
import { cleanup, commit, makeFixtureRepo, runBin, type FixtureRepo } from './helpers/pregate-fixture';

const repos: FixtureRepo[] = [];
afterEach(() => { while (repos.length) cleanup(repos.pop()!); });

const APPROVAL = 'Approved by the repo owner on 2026-01-15: ship the mechanical rename unsplit.\nEvidence: rename-proof.log (every hunk is the rename), review notes in issue #12.\n';

/** A money change beside about 2.6 MB of renamed data, so every reader's diff is over the ceiling; `small` keeps only the money change. */
function branch(small = false): FixtureRepo {
  const repo = makeFixtureRepo({ prefix: 'gstack-oversize-' });
  repos.push(repo);
  const files: Record<string, string> = { 'src/charge.ts': 'export const spend_cap_usd = 5;\n' };
  if (!small) for (let k = 0; k < 6; k++) files[`data/renamed/t${k}.json`] = ('{"x": "' + 'y'.repeat(200) + '"}\n').repeat(2000);
  commit(repo, files);
  return repo;
}
const record = (repo: FixtureRepo, text: string) => { const f = path.join(repo.root, 'approval.txt'); fs.writeFileSync(f, text); return f; };
const oversize = (repo: FixtureRepo, extra: string[]) => runBin(repo, 'gstack-review-dispatch', ['oversize', '--base', 'main', ...extra]);
const write = (repo: FixtureRepo, body: string, extra: string[]) =>
  runBin(repo, 'gstack-ship-receipt', ['write', '--pr', '7', '--base', 'main', '--version', '1.0.0', '--session-kind', 'unattended', '--body', body, ...extra]);

describe('the approval replaces the review only over the ceiling', () => {
  // Value: protects=the ceiling still refuses by default, and the approval route needs a real record; fails_when=an over-ceiling
  //   pass renders without the approval, oversize approves with no, a missing or an empty record, or writes anything;
  //   seam=gstack-review-dispatch pass and oversize on a real repository; no_claim=what /ship's parent does after the line
  test('without the record an over-ceiling pass refuses; a missing or empty record is refused; a valid one is approved', () => {
    const repo = branch();
    const out = path.join(repo.root, 'pass');
    const refused = runBin(repo, 'gstack-review-dispatch', ['pass', '--base', 'main', '--out', out, '--pass', 'p1']);
    expect(refused.status).toBe(EXIT.refused);
    expect(refused.err).toContain('(REVIEW_DIFF_TOO_LARGE)');
    expect(fs.existsSync(out)).toBe(false);

    for (const [extra, why] of [[[], 'no approval record was named'], [['--oversize-approval', path.join(repo.root, 'none.txt')], 'cannot read'], [['--oversize-approval', record(repo, ' \n\n')], 'is empty']] as const) {
      const r = oversize(repo, [...extra]);
      expect({ status: r.status, out: r.out }).toEqual({ status: EXIT.refused, out: '' });
      expect(r.err).toContain(why);
      expect(r.err).toEndWith('nothing was written (OVERSIZE_APPROVAL_INVALID)\n');
    }

    const file = record(repo, APPROVAL);
    const ok = oversize(repo, ['--oversize-approval', file]);
    expect(ok.status).toBe(EXIT.ok);
    const m = /^REVIEW_OVERSIZE_APPROVED: bytes=(\d+) max=(\d+) approval=(\S+) sha256=([0-9a-f]{64}) /.exec(ok.out);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(REVIEW_DIFF_MAX_BYTES);
    expect([Number(m![2]), m![3], m![4]]).toEqual([REVIEW_DIFF_MAX_BYTES, file, createHash('sha256').update(APPROVAL).digest('hex')]);
    expect(repo.git('status', '--porcelain')).toBe('');
  }, 240_000);

  // Value: protects=a diff that fits the ceiling is reviewed as written, at Step 9 and at receipt write; fails_when=oversize
  //   approves, or write records an approval, for a diff under the ceiling; seam=gstack-review-dispatch oversize and
  //   gstack-ship-receipt write
  test('within the ceiling oversize does not apply the record and write refuses it', () => {
    const repo = branch(true);
    const file = record(repo, APPROVAL);
    const r = oversize(repo, ['--oversize-approval', file]);
    expect(r.status).toBe(EXIT.ok);
    expect(r.out).toMatch(/^REVIEW_OVERSIZE: not applied bytes=\d+ max=2000000 /);
    const body = path.join(repo.root, 'body.md');
    const w = write(repo, body, ['--oversize-approval', file]);
    expect(w.status).toBe(EXIT.refused);
    expect(w.err).toContain('the approval applies only over the review ceiling');
    expect(w.err).toContain('(OVERSIZE_APPROVAL_INVALID)');
    expect(fs.existsSync(body)).toBe(false);
  }, 120_000);
});

describe('the receipt records the approval in place of the review', () => {
  // Value: protects=an over-ceiling head ships on the owner's record, which reaches the PR body word for word with the statement
  //   that it replaced the review, and a missing or empty record writes nothing; fails_when=write refuses the head for the
  //   targeted pass no reader could run, drops or rewrites the text, or writes with a bad record; seam=gstack-ship-receipt write
  //   and read; no_claim=the queue's own verdict wording
  test('write records the text, its hash and the statement; the targeted check passes; a bad record writes nothing', () => {
    const repo = branch();
    const body = path.join(repo.root, 'body.md');
    const plain = write(repo, body, []);
    expect(plain.status).toBe(EXIT.fail);
    expect(plain.err).toContain('REVIEW_TARGETED: required=money receipt=legacy verdict=missing');

    for (const file of [path.join(repo.root, 'none.txt'), record(repo, '')]) {
      const r = write(repo, body, ['--oversize-approval', file]);
      expect(r.status).toBe(EXIT.refused);
      expect(r.err).toContain('(OVERSIZE_APPROVAL_INVALID)');
      expect(fs.existsSync(body)).toBe(false);
    }

    const file = record(repo, APPROVAL);
    const w = write(repo, body, ['--oversize-approval', file]);
    expect(w.status, w.err).toBe(EXIT.ok);
    expect(w.err).toContain('review=owner-approved');
    const text = fs.readFileSync(body, 'utf8');
    const receipt = extractReceipt(text).receipt!;
    expect(receipt.review_oversize_approval).toMatchObject({ max_bytes: REVIEW_DIFF_MAX_BYTES, approval_sha256: createHash('sha256').update(APPROVAL).digest('hex'), approval: APPROVAL.trimEnd() });
    expect(receipt.review_oversize_approval!.diff_bytes).toBeGreaterThan(REVIEW_DIFF_MAX_BYTES);
    expect(receipt.review_oversize_approval!.statement).toContain('Pre-landing review did not run');
    expect(receipt.review_oversize_approval!.statement).toContain('the recorded owner approval below replaced it');
    expect(receipt).not.toHaveProperty('review_targeted');
    expect(runBin(repo, 'gstack-ship-receipt', ['read', '--body', body]).status).toBe(EXIT.ok);
  }, 240_000);
});
