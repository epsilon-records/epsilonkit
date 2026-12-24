---
id: forks
title: Forks and upstream updates
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# Forks and upstream updates

A fork is a repository we copied from someone else's project and still take updates from. That project is its "upstream". Every fork takes upstream's changes once a week, through a pull request.

## Our forks

| Fork                         | Upstream        | Code owner      |
| ---------------------------- | --------------- | --------------- |
| `epsilon-records/epsilonkit` | `stablyai/orca` | Caspian Epsilon |

- This covers the `epsilon-records` organization, not forks in personal accounts.
- Add a new fork to this table, with a code owner, before anyone changes its code.
- Rune Voss owns this process and runs the automation. The code owner decides what happens to our own code in a sync. The CTO settles disagreements.

## The weekly sync

It runs every Wednesday at 09:00 UTC, the day after the weekly release, so a sync has six days on main before it ships.

1. **Choose the version.** Take upstream's newest stable release that has been out for at least three days. Sync to the commit on upstream's main branch where that release was cut, not to the release tag, because tags carry release-only commits. If we already have that commit, stop.
2. **Make a branch** from our main, named `sync/upstream-<version>`, and merge upstream into it. Never push or merge upstream straight to main.
3. **Open one pull request.** It lists the upstream version, each conflict and how it was settled, and any changes to workflows, sign-in, permissions, licences or stored data. If last week's sync is still open, update it instead of opening another.
4. **Merge it** under the rules below, always with a merge commit. Squashing loses the shared history and makes every later sync harder.

## What we take and what we keep

- **Take the whole release.** Do not pick single features out of it; that makes later syncs harder. Turn off a feature we do not want.
- **Keep ours:** the EpsilonKit name and branding, `organizations/`, our policies, our licence terms and our release settings. Always keep upstream's copyright and licence notices.
- **Workflows:** keep our version of `.github/workflows`, with one exception: carry over the changes that the new code needs, such as a renamed script or a changed build step. List them in the pull request. Leave out new upstream workflows until Rune has checked what they run, cost and can access.
- **Keep our code separate.** Put new work in our own files and change upstream's files only where we must. Each change to an upstream file is a possible conflict every week.

## Conflicts

- The code owner settles conflicts. An agent may prepare the fix, but the owner checks it. The pull request records what was decided and why.
- Upstream's version wins in code we have not deliberately changed. Ours wins in the "keep ours" list. Where both sides changed behaviour on purpose, keep both or ask the owner of that feature.
- Never delete or skip a test to make a sync pass.
- Settle conflicts before the next Wednesday. If two syncs in a row are missed, the code owner tells the CTO.

## Review and merging

Every sync needs:

- All checks passing, including the secret scan, which GitHub does not currently require for merging. A false alarm needs a written reason from Marlowe Aldridge.
- A comparison showing that our own changes are still there.
- The code owner's review of every conflict and every file that both sides changed. Automatic review tools skip pull requests this large.

Who approves the merge:

- **The first two weekly syncs:** Nate.
- **After that, no conflicts and all checks passing:** it merges automatically, once the weekly release process is in use for that fork.
- **With conflicts:** it merges after the code owner's review and all checks passing.
- **Large deletions, or changes to workflows, sign-in, permissions, secrets, licence terms or how users' data is stored:** Nate, always, even with no conflicts.

If a sync changes how users' data is stored, the pull request says how to go back, before it is merged. A plain revert could leave users with data the older version cannot read.

If a merged sync breaks main, revert it the same day. To take it again later, first revert that revert; otherwise git treats the changes as already merged.

## Urgent security fixes

Do not wait for Wednesday. The code owner opens a separate pull request with only the fix, on the day we learn of it. Describe it without details an attacker could use. It follows the normal approval rules for security changes.

## Cost

- The automation uses plain git and starts an AI agent only when there is a conflict or a failed check.
- It uses only standard GitHub runners, which are free for public repositories. A private fork needs a cost estimate before it joins the weekly run.
- After two failed attempts to fix a sync, the automation stops and tells the code owner.
