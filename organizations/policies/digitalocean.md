---
id: digitalocean
title: DigitalOcean changes
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# DigitalOcean changes

Everything we run in DigitalOcean is created, changed and removed through Terraform, as a reviewed pull request. The files in `terraform/` in the private `epsilon-infrastructure` repository describe what we should have. The README there has the commands.

This covers servers (droplets), volumes, firewalls, load balancers, databases, networks, registries, keys and any other resource. It applies to people, agents and programs. Our DNS is not at DigitalOcean and follows its own policy.

## How to make a change

1. Edit the Terraform files on a branch.
2. Run `terraform plan` and put a summary in the pull request: what is added, changed, replaced and destroyed, and the change in monthly cost. Leave out secrets and private addresses. If you have no access, open the pull request and Rune Voss adds the plan.
3. A second agent reviews the final commit, and the founder approves it. Servers, spending and large deletions are on the list of [decisions the founder keeps](decisions.md).
4. After the merge, one person makes a new plan from main, checks that it matches the approved one, and applies exactly that saved plan. If it differs, stop and ask again. When a change touches several servers, `epsilon-agent-01` always goes last, because the network is set up from it.
5. Check that the service works and that a new plan shows no changes.

Rune Voss owns the setup and applies changes. Anyone may open the pull request.

A plan that replaces a server destroys it and everything on its disk. Never apply one unless the pull request says so in plain words and a tested backup exists.

## Not allowed

- Creating, changing or removing resources in the DigitalOcean dashboard.
- Doing the same with `doctl`, the API or a script. Reading is fine.
- Changing the Terraform state by hand to make a plan look clean.

## Allowed without a pull request

- Restarting a server, after telling its owner.
- Taking a snapshot before a change, within the monthly limit the founder set. Restoring one always needs a person's approval.

## Emergencies

A change by hand is allowed only in an emergency, such as an outage.

1. Make the smallest change that works. Do not delete anything that cannot be restored.
2. Tell Rune Voss at once: what changed, when and why.
3. Open a pull request right after that puts the same change in Terraform. It is finished when a new plan shows no changes.

## Temporary GPU servers

AudioKit may start and stop temporary GPU servers with its own program, because each one lives only minutes or hours. The fixed parts, such as the firewall and keys, stay in Terraform. The program must enforce the spending limit the founder set and remove every server it starts.

## Resources that are not in Terraform yet

Some servers are older than this policy. We import them one at a time. An import must change nothing: its plan shows only the import, with nothing added, changed or destroyed.

Until a resource is imported, a change to it starts with its import. A resource we are about to remove is not imported. Its description may stay in the files as comments. Never comment out a resource that is already imported, because Terraform would then destroy it. Removing one still needs the founder's approval.

Changes inside a server, such as software and settings, are not covered here. Those belong in Ansible.

Decided by the owner on 2026-12-24 (EPSILON-816).
