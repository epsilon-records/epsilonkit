---
title: "Waterfall's Ghosts: Why the Old Failure Doesn't Apply"
description: 'The classic waterfall failure modes — batched learning, big upfront design, contract rigidity, absence of feedback — and exactly which structural reasons agents dissolve versus which habits they inherit.'
---

# Waterfall's Ghosts: Why the Old Failure Doesn't Apply

Say "write the spec, then build the whole thing" to a generation of
engineers and they flinch, correctly: that is waterfall, and waterfall has a
trial record. This chapter takes the flinch seriously, names waterfall's five
failure modes precisely, and shows which ones the method dissolves
_structurally_ and which ones it merely _claims_ to dissolve — the honest
version, because the difference is where teams actually die.

The first thing to say is that waterfall's epitaph was misread. Its critics
said it failed because requirements change. That's true but incomplete —
requirements always changed, and iterative processes were born managing that.
The real killer is in Royce's own 1970 paper, which described waterfall to
argue _against_ it: the failure is **deferred learning**. Each phase's output
is signed before reality can comment on it, so every mistake is discovered at
the latest possible moment, in the most expensive representation, by someone
who can't change the earlier phase.

Now the five ghosts.

## Ghost 1: Batched feedback

_Waterfall:_ testing happens after design, months from either. Learning per
unit time approaches zero; the integration phase is where reality files its
complaints, all at once.

_Epsilon's answer:_ feedback is _continuous and mechanical_ — CI on every
iteration turn (Chapter 6), gates on every diff (Part III). Not "agile
ceremonies," actual machines saying no hourly. This ghost is structurally
gone, provided you built the gates. Without EXP, the method degrades to
waterfall-with-faster-sprints, and every one-shot is a mini integration storm.

```mermaid
flowchart LR
    subgraph waterfall ["Waterfall: learning deferred to the end"]
        direction LR
        R[Requirements] --> D[Design] --> I[Implement] --> T[Test] --> S[Ship]
        T -. reality objects, expensively .-> R
    end
    subgraph epsilon ["Epsilon: learning at every edge"]
        direction LR
        SP[Spec] --> OS[One-shot] --> V{Verdict}
        V -- hourly --> OS
        V -- teaches --> SP
    end
```

## Ghost 2: Big upfront design as identity

_Waterfall:_ the architecture is decided before anything is known, then
defended, because it carries the designer's status. Changing it late is
career-costly, so the system bends around the design instead of the design
bending around reality.

_Epsilon's answer:_ structure is decided by _generating and discarding_, not
by defending (Chapter 5's two-shot budget). When the design's cost approaches
zero, the ego's rationale approaches zero too — the second skeleton is cheap,
and the person who wrote the first has no promotion stake in it. This ghost
dies of economics, honestly. One caveat: the _spec author_ can acquire the old
defender role, since prose is cheap but authorship feels precious. Reviewing
specs like code, and re-deriving them from reality after every learning
incident (the loop's exit in Chapter 6), is the hygiene that keeps this ghost
from possessing the new machine.

## Ghost 3: Contract rigidity

_Waterfall:_ the signed spec is a contract between parties with opposed
interests; renegotiation is adversarial, so defects get _worked around_ in
code rather than fixed upstream — drift by mutual agreement.

_Epsilon's answer:_ the spec has no second party to contract with; the agent
has no ego, no union, and no change-order process. Renegotiation costs one
message, and the ladder rule — no level may contradict upward, corrections
enter at the level that owns them — makes renegotiation the _normal_ path
rather than the escalatory one. This is the ghost that dissolves most cleanly,
and it's worth noticing that nothing here is about model capability: it's
about removing a principal-agent problem.

## Ghost 4: The illusion of completeness

_Waterfall:_ a hundred-page requirement document is _read_ as though it were
_knowable_; sign-off confers false confidence, and the unknowns hide in the
document's silence.

_Epsilon's answer:_ the one-shot is explicitly epistemic — its purpose is to
find out what the spec means (Chapter 5's interview metaphor) — and L1 specs
carry non-goals and constraints instead of coverage theater. The strongest
structural anti-illusion device is the L3 executable layer (Chapter 4): a
test suite can fail, which is a fact about your sentences that a document
cannot provide — it tells you which of them were load-bearing. This ghost is _managed_, not
killed: an agent will happily build a complete thing against an incomplete
spec, and the build's completeness will read as correctness to a tired human.
The countermeasure is the review question from Chapter 5, asked on every PR:
what did the confident skeleton not know?

## Ghost 5: Phase ownership

_Waterfall:_ different teams own each phase; knowledge doesn't cross; the
implementers inherit decisions they can't question and information they can't
get.

_Epsilon's answer:_ one loop owner, many machine executors. The implementer is
stateless by design and _must_ be handed everything — which is precisely what
an AGENTS.md culture enforces: if it isn't written down at the right level,
nobody (human or otherwise) executes on it. The ghost inverts into a forcing
function: the old waterfall's failure was that documentation was _mandatory
and stale_; Epsilon's is that documentation is _optional and instantly
consequential_ when missing. Consequence is the difference that matters.

## The honest summary

| Ghost                    | Status                         | Condition                          |
| ------------------------ | ------------------------------ | ---------------------------------- |
| Batched feedback         | Dissolved structurally         | Only if gates exist (Part III)     |
| Design defended          | Dissolved by economics         | If two-shot budget actually spent  |
| Contract rigidity        | Dissolved — no second party    | Watch for spec-author ego          |
| Illusion of completeness | Managed, never killed          | Review asks the question, every PR |
| Phase ownership          | Inverted into forcing function | Culture debt if specs rot          |

Which is the right time to say the quiet part: the method without the
discipline is waterfall wearing a headset. Two of five ghosts go away only if
you build the verification machinery; one goes away only if you actually
discard first skeletons; one never goes away. Epsilon's bet is that teams can
build these things deliberately, because agents make the _costly_ parts of
them (writing tests, generating gates, keeping docs current) nearly free —
and the cheap parts (deciding what must be true) were always the human part.
Part III is the machinery.

## Exercises

1. Find the sign-off artifact on your project with the most deferred
   learning (the phase whose mistakes are discovered last). Write its ghost's
   number and the sentence an hourly machine verdict would need to exist.
2. Attend the next meeting where a design decision is defended on grounds of
   seniority or sunk cost. Apply the economics test: what would it cost to
   regenerate the design this week? Say it out loud and note the room's
   reaction — that reaction is Ghost 2, alive in your org.
3. Take one old spec document that is now wrong and figure out which ghost
   signed it: batched feedback, defended design, unrenegotiated contract,
   illusion of completeness, or lost knowledge. Ghosts explain postmortems
   faster than blame does.
