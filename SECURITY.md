# Reporting a security flaw

Email **bohueilin@originphysicalai.com** with "Security report" in the subject. The same
address is in [`/.well-known/security.txt`](https://originphysicalai.com/.well-known/security.txt).

## Scope

- The public site at https://originphysicalai.com, built from `apps/origin-web`.
- The verifier code in this repository: `packages/verifier-core`, `packages/evidence` and the
  `/verify` page (`apps/origin-web/src/verify`).

## What counts

- A record that `/verify` reads as VALID or UNTRUSTED while it states a result that the replay of
  its own battery and oracle should reject.
- An edit to a record, trace or receipt that a check on this site or in this repository says it
  detects, and that passes that check.
- Script or markup in a pasted record, a shared link or a data file that runs on a page of the
  site.
- Anything that lets a visitor read or change data behind the owner console.

Please send the record, link or steps that show it. Do not test against other people's data
and do not run load or denial-of-service tests against the site.

## What to expect

No bug bounty is offered. Origin is a prototype: there are no customer accounts or
deployments, and nothing here is a production service.
