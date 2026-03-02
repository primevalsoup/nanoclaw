# agent-runner index.ts modifications

## Changes

1. **Extend `ContainerInput` interface** — add `remoteMcpServers?: Record<string, { url: string; headers?: Record<string, string> }>` to match host-side type.

2. **Build dynamic `mcpServers` object** — start with the built-in `nanoclaw` stdio server, then merge each remote server as `{ type: 'http', url, headers }`.

3. **Build dynamic `allowedTools` array** — include `mcp__<name>__*` wildcard for each remote server alongside the existing `mcp__nanoclaw__*`.
