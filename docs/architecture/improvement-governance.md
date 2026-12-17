# SABI AI — Self-Improvement and Deployment Governance

## Policy
SABI AI may analyze its own observed failures, research alternatives, prepare code changes and test them in the local sandbox. It may not deploy changes to production without the user's explicit approval.

## Improvement lifecycle
1. Detect: identify a bug, limitation, regression or measurable opportunity.
2. Explain: create a proposal with evidence, expected benefit, risks and affected components.
3. Plan: list exact files, dependencies, commands, permissions and rollback approach.
4. Isolate: create a separate local improvement workspace or version-control branch.
5. Implement: generate a patch without modifying the active production build.
6. Validate: run tests, static analysis, dependency/security checks and regression tests.
7. Review: present a human-readable diff, test report, risk summary and deployment target.
8. Approve: require an explicit user action tied to the exact patch/version and target.
9. Deploy: only the approved artifact may be promoted; approval is invalidated if the artifact changes.
10. Verify and rollback: perform health checks and preserve a known-good rollback point.

## Approval requirements
Approval must be explicit, informed and scoped. The approval screen must identify:
- exact version or patch hash;
- files and behaviors changed;
- permissions and dependencies added;
- test results and known failures;
- destination/environment;
- rollback method.

No approval may be inferred from silence, prior approvals, general conversation or a broad preference.

## Protected components
The AI cannot independently alter or bypass:
- authentication and authorization;
- approval enforcement;
- sandbox isolation;
- secrets handling;
- audit logging;
- policy evaluation;
- deployment credentials and signing keys.

Changes to protected components require separate, elevated review and cannot weaken the approval gate.

## Audit trail
Record proposal creation, patch identity, test runs, user approval/decline, deployment result and rollback. Logs should be tamper-evident and avoid storing secrets or unnecessary private prompt content.
