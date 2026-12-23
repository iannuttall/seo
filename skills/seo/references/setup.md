# Setting up in each agent

These are the commands the setup prompts on seoskill.dev use for step 2 and step 3 of "Set up SEO Skill" in SKILL.md. Skip the add step when the agent already lists seoskill with the URL https://seoskill.dev/mcp.

## Claude Code

- Add the server with `claude mcp add --transport http --scope user seoskill https://seoskill.dev/mcp`. `claude mcp get seoskill` shows whether it is there already.
- Run `claude mcp login seoskill`. It opens the person's browser to sign in with Google. If it times out, ask them to type /mcp, choose seoskill and sign in.
- `claude mcp list` shows seoskill as Connected when it works. When it does not, read the error from `claude mcp get seoskill`.
- The person restarts with `claude --continue` so the tools load.

## Codex

- Add the server with `codex mcp add seoskill --url https://seoskill.dev/mcp`. Some steps need network access or write outside the project folder, so ask the person to approve them.
- Run `codex mcp login seoskill`. It opens the person's browser to sign in with Google.
- `codex mcp list` shows seoskill as enabled and signed in when it works.
- The person restarts Codex. In a terminal, `codex resume --last` keeps the conversation.

## Cursor

- In ~/.cursor/mcp.json, add `"seoskill": { "url": "https://seoskill.dev/mcp" }` under "mcpServers". Create the file if it is missing, and keep every other server in it.
- Ask the person to open the MCP section of Cursor's settings and sign in when seoskill asks.
- The same settings page shows seoskill as connected with its tools listed.
- The person starts a new chat so the tools load.

## VS Code

- Ask the person to open the Command Palette, run `MCP: Add Server`, choose HTTP, enter https://seoskill.dev/mcp with the ID seoskill and pick Global.
- They sign in with Google when VS Code opens the browser for seoskill.
- `Chat: Open Customizations`, then MCP Servers, shows seoskill running with its tools listed.
- The person starts a new chat so the tools load.

## Gemini CLI

- Add the server with `gemini mcp add --transport http --scope user seoskill https://seoskill.dev/mcp`.
- Ask the person to type /mcp auth seoskill and sign in with Google in the browser it opens.
- `gemini mcp list` shows seoskill as Connected when it works.
- The person restarts Gemini CLI so the tools load.

## Windsurf and Devin Desktop

- Add the server with `devin mcp add -s user seoskill https://seoskill.dev/mcp`. In Cascade without the devin command, add `"seoskill": { "serverUrl": "https://seoskill.dev/mcp" }` under "mcpServers" in the MCP config file, keep its other servers, and ask the person to press refresh in the MCP menu.
- Run `devin mcp login seoskill`. It opens the person's browser to sign in with Google.
- `devin mcp list` shows seoskill as connected. Needs authentication means the sign-in did not finish.
- The person starts a new session so the tools load.

## Amp

- Add the server with `amp mcp remote --personal add seoskill https://seoskill.dev/mcp --auth oauth`. If that needs the person, ask them to add it at ampcode.com/settings/mcp-servers instead.
- When Amp starts the OAuth sign-in, the person signs in with Google.

## Any other agent

Add https://seoskill.dev/mcp as a remote HTTP MCP server named seoskill with the agent's own command or config file. If you cannot add MCP servers yourself, find the agent's steps at https://seoskill.dev/integrations and walk the person through them.

## Connecting more data

Each of these returns a link from `seo_account`. Give the person the link and wait until they say it is done, then call `seo_account` again to check. Never ask them to paste a key or password into the chat.

- For Bing Webmaster Tools, call `seo_account` with connect "bing". The person signs in to Bing with an account that has the site verified. To add a different Bing account, they sign out of Bing Webmaster Tools first.
- For Clicky, call `seo_account` with connect "clicky". The person adds their Clicky account, or one site with its site ID and sitekey.
- For their own DataForSEO or Ahrefs account, call `seo_account` with connect "dataforseo" or "ahrefs". The provider then bills their account instead of the plan's usage.
