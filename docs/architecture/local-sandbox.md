# SABI AI — Local Sandbox Design

## Non-negotiable boundary
The development sandbox is local-only. Source code, project files, build artifacts, test execution and experimental runs remain on the user's device unless the user explicitly exports or synchronizes selected artifacts. SABI AI must not silently upload workspace contents.

## Runtime model
- Desktop: preferred full-featured environment using a local sandbox manager and isolated containers or OS-level sandboxes where available.
- Android/iOS: limited workspace capabilities using app-private storage and platform-approved execution APIs. Arbitrary privileged shell access is not assumed.
- Web: browser-local preview and supported WebAssembly/WebContainer-style execution only where browser support and isolation permit. A browser tab cannot be treated as a full operating-system container.

## Workspace lifecycle
1. User creates or opens a project.
2. Sandbox manager allocates an isolated workspace.
3. AI proposes a plan and lists files/dependencies it intends to change.
4. User authorizes the run and any required network access.
5. Commands execute under resource limits and an allowlisted toolchain.
6. Logs, diffs, test results and generated artifacts are captured locally.
7. Workspace can be saved, exported or discarded by the user.

## Isolation and resource controls
- Separate workspace directory per project/run.
- No access to app secrets, production credentials, unrelated user files or system keychains.
- Network disabled by default; explicit per-run allowlists when required.
- CPU, memory, storage, process count and execution-time limits.
- Dependency installation requires review or configured trusted registries.
- No privileged containers, host mounts or unrestricted shell by default.
- Process termination, workspace reset and artifact cleanup controls.
- Immutable run logs and clear indication of commands executed.

## Device-specific adapters
The sandbox API must expose capabilities rather than assume all devices support the same execution model. A capability check reports supported languages, runtimes, build targets, filesystem access, network mode and resource ceilings before a task begins.

## Security tests
- Verify workspace cannot read outside its assigned root.
- Verify sandbox cannot read app secrets or production environment variables.
- Verify network is denied unless explicitly granted.
- Verify resource limits and timeout termination.
- Verify project reset removes temporary artifacts.
- Verify no deployment path exists without an approval token issued by the approval service.
