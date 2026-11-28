/**
 * review-oversize — the owner's approval that replaces /ship's pre-landing review when the reviewer diff is over the
 * review ceiling (docs/ship-policy.md#oversize-approval).
 *
 * The approval is a text file the owner wrote: what was approved and the evidence it rests on. It takes effect only over
 * REVIEW_DIFF_MAX_BYTES: `gstack-review-dispatch oversize` measures the diff a full reader would get and prints
 * REVIEW_OVERSIZE_APPROVED (over) or REVIEW_OVERSIZE: not applied (under), and `gstack-ship-receipt write
 * --oversize-approval` measures the head again and records the text word for word as `review_oversize_approval`.
 * Without the approval the ceiling refuses as before (REVIEW_DIFF_TOO_LARGE).
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import type { ShipReceipt } from './headless-artifacts';
import { REVIEW_DIFF_MAX_BYTES, readSelection, type Exclusion, type ReaderDiff } from './review-exclude';

/** The most bytes an approval record may hold: its text goes into the receipt, and the receipt into a PR body. */
export const OVERSIZE_APPROVAL_MAX_BYTES = 16_000;

export interface OversizeApproval { file: string; text: string; sha256: string }
export type OversizeRecord = NonNullable<ShipReceipt['review_oversize_approval']>;

/** The approval record: a readable UTF-8 text file, not empty, within OVERSIZE_APPROVAL_MAX_BYTES. */
export function readOversizeApproval(file: string | undefined): { ok: true; approval: OversizeApproval } | { ok: false; why: string } {
  if (!file) return { ok: false, why: 'no approval record was named' };
  let bytes: Buffer;
  try { bytes = fs.readFileSync(file); } catch (e) { return { ok: false, why: `cannot read ${file} (${(e as NodeJS.ErrnoException).code ?? (e as Error).message})` }; }
  if (bytes.length > OVERSIZE_APPROVAL_MAX_BYTES) return { ok: false, why: `${file} is ${bytes.length} bytes, over the ${OVERSIZE_APPROVAL_MAX_BYTES}-byte limit for a record the receipt carries` };
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return { ok: false, why: `${file} is not UTF-8 text` }; }
  if (!text.trim()) return { ok: false, why: `${file} is empty` };
  return { ok: true, approval: { file, text: text.trimEnd(), sha256: createHash('sha256').update(bytes).digest('hex') } };
}

const FIX = `pass --oversize-approval a readable, non-empty UTF-8 text file of at most ${OVERSIZE_APPROVAL_MAX_BYTES} bytes that holds the owner's approval and the evidence it cites`;
export const invalidLine = (context: string, why: string) => `${context}: the owner approval record is refused: ${why}; fix: ${FIX}; nothing was written (OVERSIZE_APPROVAL_INVALID)`;
export const underLine = (context: string, bytes: number) => `${context}: the approval applies only over the review ceiling, and this diff is ${bytes} bytes (max ${REVIEW_DIFF_MAX_BYTES}); fix: run the pre-landing review and write without --oversize-approval; nothing was written (OVERSIZE_APPROVAL_INVALID)`;
export const approvedLine = (bytes: number, a: OversizeApproval) => `REVIEW_OVERSIZE_APPROVED: bytes=${bytes} max=${REVIEW_DIFF_MAX_BYTES} approval=${a.file} sha256=${a.sha256} (the recorded owner approval replaces the pre-landing review; /ship takes the oversize route of Step 9)`;
export const notAppliedLine = (bytes: number) => `REVIEW_OVERSIZE: not applied bytes=${bytes} max=${REVIEW_DIFF_MAX_BYTES} (the diff fits the review ceiling, so the review runs as written)`;

/** The diff a full reader gets under the base policy's selection (no role excludes): the largest any reader of the pass reads. */
export function fullSelection(root: string, mergeBase: string, x: Exclusion): ReaderDiff {
  if (x.state !== 'active') return readSelection(root, mergeBase, []);
  return readSelection(root, mergeBase, ['.', ...x.specs], x.keep.filter(k => !x.excerpt.includes(k)), x.excerpt);
}

/** The receipt's record: the approval word for word, the bytes that put the head over the ceiling and the plain statement. */
export function oversizeRecord(bytes: number, a: OversizeApproval): OversizeRecord {
  return {
    statement: `Pre-landing review did not run: the reviewer diff is ${bytes} bytes, over the ${REVIEW_DIFF_MAX_BYTES}-byte review ceiling, and the recorded owner approval below replaced it.`,
    diff_bytes: bytes, max_bytes: REVIEW_DIFF_MAX_BYTES, approval_sha256: a.sha256, approval: a.text,
  };
}
