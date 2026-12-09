# This fork

`dtoelke/gstack` is [garrytan/gstack](https://github.com/garrytan/gstack) plus a
few fixes that have not landed upstream. An install that follows it gets every
upstream release with those fixes already merged in, so the install itself
never carries a local edit.

## What the fork adds

`git diff upstream/main main` shows everything the fork adds.

- **Pre-gate fixes** (`lib/pregate/`, `docs/pregate.md`, their tests):
  - literals: an uppercase constant counts a JS/TS test of a JS/TS module as
    a consumer only when the test names the constant or quotes the module's
    path whole outside a comment (an import, or a path it runs), never for a
    comment or a shell command that mentions the path.
  - lane selection: a removed non-test path that no remaining test selects
    owes no lane.
  - lanes: a selected vitest file runs under the first script-named config
    that includes it; the `vitest_scripts` config key limits which scripts'
    configs run; a nested package.json that declares no runner defers to the
    next package.json up.
- **Review slices by attribute** (`lib/review-slices.ts`, `lib/review-brief.ts`,
  `lib/review-pass.ts`, `lib/review-exclude.ts`, `bin/gstack-review-dispatch`,
  `docs/review-policy.md#review-ceiling`, `test/review-slices.test.ts`): a slice
  reader's commands select its paths through a per-slice attributes file
  (`git -c core.attributesFile=<file> diff -- ':(top,attr:gstack-slice-<id>)'`)
  instead of naming them, so a diff whose renames cross directories is sliced
  instead of refused for a command over 24,000 argument bytes.
- **Test-policy hook** (`scripts/resolvers/testing.ts`, generated into
  `plan-eng-review/sections/review-sections.md` and
  `ship/sections/test-coverage.md`; `review/specialists/testing.md`): when a
  project's instructions carry a `## Tests` section or point to a test policy
  file, that policy overrides the coverage rules of the plan review's test
  section, of ship's coverage audit and test generation, and of the review's
  testing specialist, so a test the policy excludes is not proposed, required,
  generated or counted as a gap. Ship's coverage gate reads its
  `## Test Coverage` keys from the policy file when that file has the section.
  Two files stay as upstream ships them, because a fork copy of either
  conflicts at upstream's next change to it: `docs/context-bill.md` (it does
  not count the hook's sentences) and the content pin of
  `review/specialists/testing.md` under `test/fixtures/review-pins/` (no
  no-loss replay admits the fork's bytes). So the freshness tests in
  `test/context-bill-doc.test.ts`, `test/gen-skill-docs.test.ts` and
  `test/gen-skill-docs-idempotency.test.ts`, and the pin tests in
  `test/review-packets-removed.test.ts`, fail on the fork and pass upstream.
  Never commit a regenerated `docs/context-bill.md` here.
- **Gate-id phone exemption** (`lib/redact-patterns.ts`,
  `test/redact-context-exemptions.test.ts`, `test/approval-record.test.ts`):
  the secret scanner does not read an all-digit gate_id as a phone number in
  its own position in a `gate_disposition` row's ask or scope, so
  `gstack-approvals gate` records a disposition whose gate_id is all digits
  instead of refusing it with `APPROVAL_RECORD_SECRET`. A phone number in the
  row's reason or words, or the same digits anywhere else, still refuses.
- **Fork wiring** (`bin/gstack-update-check`, `fork/`): the version check
  reads this fork instead of upstream, and merges upstream into the fork
  first.

## How an install follows it

The install is a plain checkout of this fork: `origin` is
`https://github.com/dtoelke/gstack.git`, branch `main`. Nothing else on the
machine is configured.

Each time `bin/gstack-update-check` goes to the network (at most once an hour)
it runs `fork/sync-upstream`, which asks GitHub to merge `garrytan/gstack`
`main` into this fork's `main`. The check then compares the install with the
fork, and `/gstack-upgrade` fast-forwards the install to it. The merge needs a
`gh` login with push access to the fork; without one the check still works and
the fork just stops advancing.

## Changing what the fork adds

Never edit the files of an install. A tracked edit there is shelved by the
updater the first time one file conflicts with a release, and it blocks
`bin/gstack-upgrade`.

1. Clone the fork, commit the change on `main` and push it.
2. The install picks it up at its next version check, like any release.

A fix that upstream would take belongs in a pull request to `garrytan/gstack`
as well, from a branch cut from upstream's `main`. Once upstream merges it the
fork's copy stops being a difference.

## When the sync conflicts

The version check prints `FORK_SYNC_CONFLICT ...` and the install stays on the
version it has, patched and working. To resolve:

```sh
git clone https://github.com/dtoelke/gstack.git && cd gstack
git remote add upstream https://github.com/garrytan/gstack.git
git fetch upstream main
git merge upstream/main          # fix the conflicts, then git commit
bun install --frozen-lockfile
bun test test/pregate-policy-lane-verdicts.test.ts test/pregate-removed-paths.test.ts \
  test/pregate-selection.test.ts test/pregate-literals-consumers.test.ts
git push origin main
```

Compare the test failures with the same run on `upstream/main`: only a test
that fails on the merge and passes upstream is the merge's doing.

`FORK_SYNC_FAILED ...` means GitHub refused the merge call; the line carries
GitHub's reason (a login without push access to the fork, or a token without
the `workflow` scope when upstream changed a workflow file).
