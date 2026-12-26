---
id: versions-and-commits
title: Versions and commit messages
version: 2
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# Versions and commit messages

Every app follows [semver](https://semver.org), and every commit on main says what changed in one format. Each release reads those commits to choose the next version. This applies to new commits only. Never rewrite history to match it.

## Commit messages

```
emoji type(scope): summary (EPSILON-123)
```

- The scope and the ticket are optional. The scope is only a label.
- Write the summary as an instruction ("keep the draft", not "kept" or "keeps"), and say what changes for the person using the app.
- If the reason is not obvious, give it in the body.
- For a breaking change, put `!` before the colon and add a line to the body that starts with `BREAKING CHANGE:` and says what people must do.

| Commit      | Use it for                                                                          | Version bump |
| ----------- | ----------------------------------------------------------------------------------- | ------------ |
| ✨ feat     | something new for users                                                             | minor        |
| 🐛 fix      | something that was wrong, including text on a website or in published documentation | patch        |
| ⚡ perf     | the same result, faster or cheaper                                                  | patch        |
| 🔒 security | a security fix                                                                      | patch        |
| ♻️ refactor | shipped code reorganised, same behaviour                                            | patch        |
| 📦 deps     | packages that ship in the app                                                       | patch        |
| ⏪ revert   | undoing an earlier commit                                                           | patch        |
| 📝 docs     | files that are not published, such as a README                                      | none         |
| ✅ test     | tests only                                                                          | none         |
| 👷 ci       | build and check workflows                                                           | none         |
| 🔧 chore    | anything else that does not ship, including build and test packages                 | none         |
| any with !  | a change that breaks what people already use                                        | major        |

Describe a security fix without details an attacker could use before the release is out.

### Good

- `🐛 fix(chat): keep the draft when a chat reopens (EPSILON-123)`
- `✨ feat(bots): name new Slack bots "First Last"`
- `✨ feat(api)!: remove the unversioned /api routes`, with `BREAKING CHANGE: call /api/v1 instead of /api.` in the body

### Bad

- `Update files`: does not say what changed.
- `🐛 Fixed bug`: has no type, and does not say which bug.
- `📝 docs: correct the price on the pricing page`: visitors read that page, so it is a `fix`. As `docs` it would never be released.
- `✨ feat: remove the old login`: breaks people's sign-in without a `!`.

## Pull requests

- Nothing goes to main directly, in any repository. Every change goes through a pull request.
- The description says in detail what changed, why, and how it was tested.
- Squash-merge each pull request on its own. Never squash several together, because their types would be lost.
- The pull request title becomes the commit subject, so write it in the format above. The description becomes the commit body.
- The one exception to squashing is merging official Orca into EpsilonKit. That also goes through a pull request, but stays a merge commit.

## Choosing the version

1. Read only the commits made directly on main (`git log --first-parent`) since the app's last release tag. A merge of official Orca counts as one commit.
2. In a repository with several apps, the changed files decide which apps are released.
3. Read the type and the `!`, never the emoji. The biggest bump wins. If nothing causes a bump, there is no release.
4. A `BREAKING CHANGE:` line without the `!` still counts as major.
5. Below 1.0.0, a breaking change bumps the minor version instead.
6. A commit in another style, or with an unknown type, counts as a patch. That app's release waits until a person has checked it.
7. An app without a release tag starts from the version it has now. A person confirms its first release number.

Approved by the owner on 2026-12-24. Version 2 (2026-12-26, EPSILON-1060) says "each release" where it said "the weekly release", because the owner replaced weekly releases with nightly ones.
