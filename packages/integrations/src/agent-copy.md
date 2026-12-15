You are reading {{PAGE_URL}}.

Microlink lets agents use the web. {{LISTING_INTRO}}

It runs as a remote MCP server at {{MCP_SERVER_URL}} and signs in with OAuth, so never ask for an API key. Ask the person before approving access or creating an account on their behalf, and never enter their credentials for them.

Set it up:

1. {{SETUP}}

2. Check it: call `microlink_screenshot` on {{VERIFY_URL}}. If no `microlink_` tools are available, or the call returns an error, stop and tell the person what failed. Do not carry on as if the tools worked.

3. Once the screenshot comes back, tell the person Microlink is ready and suggest a first request, such as "{{VERIFY_PROMPT}}".

What it can do:

{{CAPABILITIES}}

What it can access:

{{DATA_ACCESS}}

What the person needs: {{BEFORE_CONNECTING}}

Reference:

- MCP endpoint: {{MCP_SERVER_URL}} (Streamable HTTP, OAuth)
- Docs: {{DOCS_URL}}
- Every client: {{INTEGRATIONS_URL}}
