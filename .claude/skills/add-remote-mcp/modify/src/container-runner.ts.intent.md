# container-runner.ts modifications

## Changes

1. **Add `readMcpServersConfig()`** — reads `mcp-servers.json` from project root, returns parsed config with `url` and optional `tokenEnv` per server.

2. **Extend `readSecrets()`** — reads the fixed whitelist PLUS any `tokenEnv` values from the MCP config, so tokens are resolved from Keychain/.env alongside existing secrets.

3. **Extend `ContainerInput` interface** — add `remoteMcpServers?: Record<string, { url: string; headers?: Record<string, string> }>`.

4. **Resolve MCP configs in `runContainerAgent()`** — before stdin write, read MCP config, resolve tokens into Authorization headers, attach to `input.remoteMcpServers`. Delete after write (same pattern as secrets).
