---
name: verify-remotely
description: Verify a change on a remote host, where the build and test tools live. Use when an edit or a read is not enough, or the user says to check on the other machine; when the host is unreachable, record the pending command instead of claiming a pass.
---

# Verify remotely

The agent edits on one machine. The build and test commands run on a host that
holds the toolchain and the repos. The repos have no CI, so a real command with
an exit code is the only proof.

## 1. Name the host

Take the host name from the user's words. When the user names none, use the
build host on the tailnet: `macbook`.

```bash
HOST=macbook
```

Write the name in the report, and use it in every command. Do not guess a second
host, and do not replace the remote check with a local run.

## 2. Prove the host is reachable

```bash
ssh -o BatchMode=yes -o ConnectTimeout=5 "$HOST" true
```

Done when the command exits 0. If it fails, stop and report "Verification
pending: $HOST unreachable", with the exact command you would have run. Report a
pass only with an exit code.

## 3. Push the branch

The host verifies pushed code, not the local working tree.

```bash
git push -u origin <branch>
```

Done when the branch is on origin.

## 4. Check in a detached worktree

Use a detached worktree, so the host's working tree stays untouched. It may hold
uncommitted work.

```bash
ssh "$HOST" 'cd <repo> && git fetch origin && git worktree add --detach /tmp/verify-<id> origin/<branch>'
ssh "$HOST" 'zsh -lc "cd /tmp/verify-<id> && <command>"'
ssh "$HOST" 'cd <repo> && git worktree remove /tmp/verify-<id> --force'
```

Keep the worktree when the check fails, so you can inspect it. An SSH command
starts with a minimal `PATH` (`/usr/bin:/bin:/usr/sbin:/sbin`); the build tools
live in `/opt/homebrew/bin`, so run every check through `zsh -lc`.

Done when the check returns an exit code.

## 5. Commands by repo

The table describes `macbook`. For another host, ask for the repo path and the
command first; do not assume the same paths.

| Repo | Host path | Command |
| --- | --- | --- |
| iit | `~/Documents/T2Knock/iit` | `go test ./...` |
| pim | `~/Documents/adam/pim` | `make test` |
| pim-ui | `~/Documents/adam/pim-ui` | `npm run typecheck && npm run lint && npm test` |
| infrastructure | `~/Documents/adam/infrastructure` | `gcx resources push -p ./rules --dry-run`, then `kubectl diff` |
| linko | `~/Documents/T2Knock/linko` | no tests; open the page |

`pim` tests need OpenSearch and Temporal port-forwards. Start them with
`make opensearch-forward` and `make temporal-dev` before the test, and stop them
after.

## 6. Report

Done when you return the host, the command, the exit code, and the tail of the
output, and state which checks passed and which did not run.
