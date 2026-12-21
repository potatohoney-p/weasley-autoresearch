# Security Policy

## Reporting a vulnerability

Do not put details of a suspected vulnerability in a public issue, pull request, or discussion.

1. If the repository's
   [Security tab](https://github.com/potatohoney-p/weasley-autoresearch/security) offers
   **Report a vulnerability** (GitHub private vulnerability reporting), use it.
2. If that option is unavailable, open an issue in
   [`potatohoney-p/weasley-autoresearch`](https://github.com/potatohoney-p/weasley-autoresearch/issues)
   titled "Security contact request" that asks for a private contact. Do not include any
   details of the vulnerability in the issue. The maintainer will reply there with a private
   channel.

In the private report, include reproduction steps, affected versions, and the expected impact
when possible.

## Security model

Weasley AutoResearch intentionally executes user-configured benchmark and hook commands with the
current user's permissions. It can also modify a Git working tree and create commits or branches.
Those documented capabilities are not vulnerabilities by themselves.

Security issues include, but are not limited to:

- modifying or deleting pre-existing user work despite the clean-worktree guard;
- executing commands outside the configured experiment flow;
- escaping the selected working directory through configuration or path handling;
- leaking prompts, logs, credentials, environment data, or hook output;
- silently accepting malformed configuration in a way that weakens safety controls; or
- publishing undeclared files or running unexpected install-time code.

Use a dedicated branch or worktree, review benchmark and hook scripts before execution, avoid
putting secrets in `.auto/`, and apply provider-side spend limits for unattended sessions.
