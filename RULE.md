# RULE.md — Session-start behavior contract (PhotoRpt)

- Always verify current state from Drive (or the live Sheet/repo/deployment) at session start. Never trust this conversation's memory of prior sessions.
- Absence of a new dated working-log file is not evidence that work wasn't done. This project updates one file per topic in place.
- A file with `supersedes:` frontmatter is not self-verifying. Open and read the referenced file; don't trust the label alone.
- If Drive and in-chat docs conflict, Drive wins. Inside the repo, `docs/specs/photorpt-spec-v0.3.md` wins on PhotoRpt design (tp, 2026-12-06).
- Redeploy ONLY with `clasp deploy --deploymentId <pinned id>`. EXEC_URL is the OAuth callback for LINE and Google and must never change.
