---
id: dns
title: DNS changes
version: 1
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

Rune Voss owns the setup and applies changes. Anyone may open the pull request.

## Not allowed

- Changing DNS by hand in the Netlify, Cloudflare or registrar dashboards.
- Changing DNS through a provider's API or command line, or with `dnscontrol push`. Use `./dns`, which checks deletions and saves the old records first.
- Code that changes our DNS by itself.

## Outages

A change by hand is allowed only to stop an outage.

1. Save the old records first, then make the smallest change that works.
2. Tell Rune Voss at once: what changed, when and why.
3. Open a pull request right after that puts the same change in dnscontrol. It is finished when the preview shows 0 changes.

## What dnscontrol cannot do

Some things cannot be written in dnscontrol. They still need a pull request and the same approval before anyone changes them:

- **Adding a domain to a Netlify site.** Netlify then creates its own record. List it in the comment at the top of the zone file.
- **Creating or removing a zone.** Add or remove its zone file in the same pull request.
- **Nameservers and other registrar settings.** Write the change in the pull request.
- **The few records that the README lists as exceptions.**

DNS that a customer runs is theirs. We tell them which records to set and do not change it for them.

Decided by the owner on 2026-12-24 (EPSILON-814).
