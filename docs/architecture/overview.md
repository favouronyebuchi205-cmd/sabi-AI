# SABI AI — System Architecture

## Product objective
SABI AI is a cross-platform, hybrid AI assistant for Android, iOS and the web. It supports voice and text, multimodal inputs, task-oriented agents, user-controlled memory, integrations and a local development laboratory.

## Architectural principles
- Hybrid by design: local processing is preferred when it can complete the task; cloud processing is used only when permitted and useful.
- Provider independence: model providers are adapters behind a model gateway, not hard-coded throughout the application.
- Least privilege: agents receive only the tools and permissions needed for a task.
- Human control: sensitive actions and all production deployments require explicit user approval.
- Local sandbox: development, code execution, builds and experiments run on the user's own supported device.
- Observable execution: tasks, tool calls, errors, approvals and sandbox runs produce auditable events.
- Graceful degradation: offline features remain available without pretending that cloud-level capability is available offline.

## High-level components
1. Flutter mobile clients (Android/iOS): voice, chat, camera/document input, notifications, settings and local runtime integration.
2. Next.js web client: responsive chat, workspace, files, agent management, settings and supported browser-local capabilities.
3. Application API: authentication, user preferences, conversations, memory metadata, agent orchestration and integration callbacks.
4. Model gateway/router: routes requests to local or cloud model adapters according to connectivity, capability, latency, cost and privacy policy.
5. Local runtime: device-side model inference and local speech services when hardware and platform APIs support them.
6. Agent runtime: plans tasks, requests scoped tools, enforces policies and records execution traces.
7. Memory service: user-approved facts and knowledge with provenance, retention and deletion controls.
8. Local sandbox manager: creates isolated workspaces, runs approved development tools and captures test output.
9. Supabase: identity, synchronized user data, metadata, storage and realtime coordination. It is not the local code-execution environment.

## Request routing
The router evaluates:
- network availability;
- task type and required model capability;
- user privacy mode and data-sharing consent;
- local model availability and device resource limits;
- whether the task requires current web data or a cloud integration.

Routing modes:
- Local: keep prompts and files on-device and use available local models/tools.
- Cloud: send only the minimum permitted context to a configured cloud provider.
- Hybrid: perform private preparation locally, then send an explicitly permitted minimized request to a cloud provider.
- Ask: pause and request user choice when policy or privacy requirements are ambiguous.

## Core product modules
- Home and universal assistant
- Chat and voice
- Agents and agent collaboration
- Research and web-connected tasks
- Vision and document understanding
- Memory and personal knowledge
- Files and knowledge library
- Automations and integrations
- Local development sandbox
- Improvement proposals and approval queue
- Settings, privacy, security and device permissions

## Deployment boundaries
The mobile/web clients, cloud API and local sandbox are separate trust zones. The local sandbox does not receive production credentials. Cloud services do not gain arbitrary access to local files; access is mediated by explicit platform permissions and user actions.
