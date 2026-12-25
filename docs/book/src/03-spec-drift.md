---
title: 'Spec Drift: The Entropy Tax'
description: 'Spec drift is the gap between what the system was meant to do and what it now does; every unrecorded paraphrase widens it, and agents widen it faster than humans ever did.'
---

# Spec Drift: The Entropy Tax

Epsilon, the letter, is how mathematicians say _a small amount_. In this book
it is a measurement: ε = the distance between **the intent of the system** and
**the behavior of the system**. The distance is never zero. The question is
whether it is _converging_.

Spec drift is how ε grows. It has a precise mechanism, and once you can name
the mechanism you can see it everywhere:

> **Every paraphrase is a rewrite.** When intent moves from one representation
> to another — head to ticket, ticket to prompt, prompt to diff, diff to next
> prompt — information is not conserved. The chain loses the _why_ first, the
> _constraints_ second, and keeps only the _what_, which is exactly the part
> that was cheap to regenerate in the first place.

Humans paraphrase too; what changed is the rate. A human who misreads a ticket
writes one wrong feature per sprint. An agent who misreads a prompt writes
three wrong subsystems per hour, confidently, in your code style, with tests
that assert its own misunderstanding. The same thermodynamics, two orders of
magnitude more entropy per unit time.

## The drift ladder

Drift is not a switch; it climbs a ladder, and each rung is cheaper to fix
than the next:

```mermaid
flowchart LR
    A["Rung 1: the spec is stale"] --> B["Rung 2: the prompt diverges from the spec"]
    B --> C["Rung 3: the diff diverges from the prompt"]
    C --> D["Rung 4: the next prompt cites the diff, not the spec"]
    D --> E["Rung 5: the spec is deleted as 'wrong'"]
```

**Rung 1** is a document problem: hours of work, zero drama. **Rung 2** means
people are now working from copies: still recoverable, but the copy is being
optimised for the conversation, not for the system. **Rung 3** is the classic
silent failure — an agent satisfies the prompt you gave and changes the
meaning. **Rung 4** is the cliff: when the next agent's context is the previous
diff instead of the original intent, drift becomes _self-sustaining_, because
the system's own history has become its specification. We have watched
four-agent handoff chains reach rung 4 in a single afternoon. **Rung 5** is
death with paperwork: the team looks at the code, looks at the spec, concludes
the spec was aspirational, and deletes it. Every later feature is now born
drifted.

Most teams believe drift means "docs got stale." That's rung 1. The expensive
rungs are 3 and 4, where the _artifact chain_ replaces the intent — and those
rungs are invisible to teams without the instruments described next.

## Instruments: making ε visible

You cannot manage a distance you can't observe, so EXP gives you four cheap
instruments (each becomes a pattern in Part IV):

1. **The spec is a file with a diff.** If intent lives in anything that can't
   be `git diff`'d and reviewed, it doesn't exist for the system. (EPSILON-900)
2. **Executable specs.** Behavior stated in prose can drift silently;
   behavior stated as a test fails loudly. The golden-journey suite exists
   specifically so rung-3 drift shows up as a red build, not a bug report.
   (EPSILON-905, EPSILON-909)
3. **The drift audit.** A periodic, mechanical question: pick N behaviors,
   trace each back to the spec text that licenses it; trace each spec sentence
   forward to the code that implements it. Anything unmatched on either side
   is ε. (EPSILON-911)
4. **Provenance discipline.** Prompts cite specs, not diffs. When an agent is
   handed work, the header of its brief names the spec file its behavior must
   match. If a chain has to cite a previous diff, the chain has hit rung 4 and
   the run gets a checkpoint, not another prompt. (EPSILON-904)

## What drift does _not_ mean

It does not mean the spec was wrong. A spec written before the code exists is
allowed to be surprised by reality; correction is the loop working
(Chapter 6). Drift means the spec was **ignored without being amended** — the
silence where a negotiation should have been. It also does not mean
"document everything." A spec that transcribes the implementation is at rung 5
already, just tidier. Epsilon specs say what must be true and why, and leave
the how to the one-shot (Chapter 4 has the line).

The tax metaphor is deliberate. Drift charges every team member, every agent,
every quarter, compounding, and never sends a bill — the bill is the feature
that takes nine times longer than the similar one, the migration nobody can
explain, the rewrite that "starts fresh." The method in Part II is, in one
sentence, **a scheme for paying the tax while it's small**: catch rung 1 and
2 in the review, 3 in CI, and treat 4 as an incident.

## Exercises

1. Grade your current project on the ladder. Which rung is true _right now_
   for your most important feature? Write the one-sentence answer; you now
   know your starting ε.
2. Take one prompt you sent an agent this week. Diff its content against the
   closest spec or ticket. List the sentences that were invented on the spot.
   Those are your personal drift sources; each one either goes into the spec
   or becomes an accepted, visible exception.
3. Run a thirty-minute drift audit (instruments list, item 3) on one module,
   solo, no tools beyond `rg`. Report the two lists — behaviors with no
   license, licenses with no implementation — to whoever owns the module. If
   this makes you briefly unpopular, you did it right.
