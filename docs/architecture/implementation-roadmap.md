# SABI AI — Implementation Roadmap

## Phase 0 — Repository and product foundation
- Inspect and unpack the existing workspace archive without overwriting the current branch.
- Identify the current framework, dependencies, entry points and existing functionality.
- Establish architecture boundaries, coding standards, environment variable policy and CI checks.

## Phase 1 — Application shell
- Responsive web shell and mobile application shell.
- Authentication and account profile.
- Chat conversation model and message history.
- Settings for model providers, privacy mode and device capabilities.

## Phase 2 — Hybrid AI core
- Provider adapter interface and model gateway.
- Local/cloud/hybrid/ask routing policy.
- Connectivity and local model capability detection.
- Streaming text responses and error/fallback handling.

## Phase 3 — Voice and multimodal
- Text-to-speech and speech-to-text adapters.
- Interruptible voice interaction where supported.
- Image and document input with explicit file/camera permissions.
- Offline voice/model capability reporting.

## Phase 4 — Agents, tools and memory
- Task planner and tool registry.
- Scoped permission grants and confirmation flows.
- User-controlled memory with provenance and retention controls.
- Research, tutor, developer and productivity agent profiles.

## Phase 5 — Local sandbox
- Local workspace manager and capability discovery.
- Isolated command execution and resource limits.
- File diff, logs, test reports and export controls.
- Mobile/browser capability-limited adapters.

## Phase 6 — Improvement governance
- Improvement proposal records and patch review UI.
- Local test and security-check pipeline.
- Approval bound to exact artifact identity.
- Deployment adapter with mandatory approval enforcement and rollback.

## Phase 7 — Hardening and release
- Threat modeling, penetration testing and privacy review.
- Cross-device synchronization and conflict handling.
- Accessibility, performance, offline and recovery testing.
- Store/web release preparation and operational monitoring.

## Implementation gate
Before changing application source, inspect and unpack the existing workspace archive and preserve its contents. Do not replace the current project with a guessed framework scaffold.
