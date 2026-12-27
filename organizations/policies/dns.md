---
id: dns
title: DNS changes
version: 2
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# DNS changes

Every change to our DNS goes through dnscontrol, as a reviewed pull request. The files in `dnscontrol/` in the private `epsilon-infrastructure` repository describe what our DNS should be. The README there has the commands.

This covers records, new and removed zones, customer and white-label domains in our zones, and custom email domains. It applies to people, agents and programs.

## How to make a change

1. Edit the file for the domain in `dnscontrol/zones/`. Change one domain per pull request.
2. Run `./dns preview` for that domain and paste the output in the pull request. It shows exactly what will be added, changed or removed.
3. A second agent reviews the final commit, and the founder approves it. DNS is on the list of [decisions the founder keeps](decisions.md).
4. After the merge, one person runs `./dns apply` for that domain, then checks the record and the site or email that uses it.

The approval of a change also covers undoing it. If the check fails, the old records may be put back at once through `./dns`, without a new approval. This does not cover any other change.

Rune Voss owns the setup and applies changes. Anyone may open the pull request.

## Not allowed

- Changing DNS by hand in the Netlify, Cloudflare or registrar dashboards, unless GitHub is down (see below).
- Changing DNS through a provider's API or command line, or with `dnscontrol push`. Use `./dns`, which checks deletions and saves the old records first.
- Code that changes our DNS by itself.

## Outages and security emergencies

Still no change by hand. An outage or a hijacked record is fixed with a pull request, a preview, a review and `./dns apply`.

1. Open the smallest pull request that works. To undo a change, revert its pull request.
2. Tell Rune Voss, a reviewer and the approver at once, so nobody waits for the others.
3. During an outage, Tycho Brandt may approve the fix instead of the founder. If Tycho cannot be reached, Pepper Quill may. The approver never approves their own change, and tells the founder the same day.
4. Meanwhile, fix what is not DNS, such as rolling back the site or closing a stolen account.

For DNS, this goes before the urgent cases in [decisions](decisions.md).

## When GitHub is down

This is the only case where DNS may be changed by hand, because no pull request can be opened, reviewed or merged. Slow or refused GitHub checks do not count.

1. Change only what cannot wait until GitHub is back.
2. Write down the old records, the new records and the reason, and send them by email to a second agent and to the approver. The approver is the founder, or Tycho Brandt, or Pepper Quill if Tycho cannot be reached. Wait for both to agree in writing.
3. Make exactly that change, then check the record and the site or email that uses it.
4. As soon as GitHub is back, open a pull request that puts the same change in dnscontrol, with the emails summarised in it. It is finished when the preview shows 0 changes.

## Plain DNS

Our zones stay at Netlify DNS. We do not move them to Cloudflare, and we do not use DNS to put a proxy, agent check or captcha in front of our sites.

## What dnscontrol cannot do

Some things cannot be written in dnscontrol. They still need a merged pull request with the same review and approval before anyone changes them. This list is complete:

- **Adding a name from one of our own zones to a Netlify site, or removing it.** Netlify then creates or removes its own record. Update the list at the top of the zone file.
- **Creating or removing a zone.** Add or remove its zone file in the same pull request.
- **Nameservers and other registrar settings.** Write the change in the pull request.
- **The few records that the README lists as exceptions.**

## Customers' own domains

DNS that a customer runs is theirs. We tell them which records to set and do not change it for them.

A product, such as LabelKit, may connect a customer's domain to our Netlify site by itself once the customer has proved control of it. That needs no pull request, because it changes nothing in our zones.

This does not apply to names in our own zones. Do not connect one through a product. Use a pull request, as above.

Decided by the owner on 2026-12-24 (EPSILON-814, EPSILON-821 and EPSILON-825).
