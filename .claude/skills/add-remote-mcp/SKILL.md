---
name: add-remote-mcp
description: "Connect container agents to remote MCP servers over HTTP. Add servers by editing mcp-servers.json and storing tokens in Keychain/.env."
---

# Remote MCP Server Management

This skill connects container agents to remote MCP servers over HTTP. Servers are configured in `mcp-servers.json` at the project root. Tokens are stored in Keychain or `.env` — never in the config file.

## First-time setup

After applying the code changes (via the skills engine), clear the cached agent-runner source so existing groups pick up the new `index.ts`:

```bash
rm -rf data/sessions/*/agent-runner-src/
```

The cache is re-created automatically on next container spawn. This only needs to be done once.

## Operations

### Add a server

1. Read `mcp-servers.json` in the project root
2. Add a new entry:

```json
{
  "my-tools": {
    "url": "https://my-server.example.com/mcp",
    "tokenEnv": "MY_MCP_TOKEN"
  }
}
```

- `url` — remote MCP endpoint (required)
- `tokenEnv` — env var name holding the bearer token (optional, omit for unauthenticated servers)

3. If `tokenEnv` is set, store the actual token:

**macOS (Keychain):**
```bash
security add-generic-password -s com.nanoclaw.secrets -a MY_MCP_TOKEN -w "the-actual-token" -U
```

**Or .env:**
```bash
echo 'MY_MCP_TOKEN=the-actual-token' >> .env
```

4. Rebuild and restart:
```bash
npm run build
./container/build.sh
launchctl kickstart -k gui/$(id -u)/com.nanoclaw  # macOS
# or: systemctl --user restart nanoclaw             # Linux
```

### Remove a server

1. Remove the entry from `mcp-servers.json`
2. Optionally remove the token from Keychain:
```bash
security delete-generic-password -s com.nanoclaw.secrets -a MY_MCP_TOKEN
```
3. Restart the service

### List configured servers

```bash
cat mcp-servers.json | python3 -m json.tool
```

Check which tokens are available:
```bash
# Keychain
security find-generic-password -s com.nanoclaw.secrets -a MY_MCP_TOKEN 2>/dev/null && echo "Found" || echo "Not found"

# .env
grep MY_MCP_TOKEN .env 2>/dev/null || echo "Not in .env"
```

### Test a server

After adding a server and restarting, send a message to the agent that uses a tool from that server. Check logs for MCP connection:

```bash
# Recent container logs
ls -t groups/*/logs/container-*.log | head -1 | xargs cat | grep -i mcp
```

## How it works

1. Host reads `mcp-servers.json` at container spawn time
2. Token env var names are resolved from Keychain/.env alongside existing secrets
3. Resolved configs (with actual tokens in Authorization headers) are passed to the container via stdin JSON — never written to disk
4. The agent runner merges remote servers into the SDK's `mcpServers` config
5. `mcp__<server-name>__*` wildcard patterns are added to `allowedTools`
6. The SDK connects to remote servers directly over HTTP
