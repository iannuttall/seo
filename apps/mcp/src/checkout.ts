import { AsyncLocalStorage } from 'node:async_hooks'

// Whether this MCP request may show checkout: plan, top-up and card links.
// ChatGPT's directory rules ban selling plans or credits in chat (OpenAI's
// plugin guidelines, 5.1), so the ChatGPT plugin connects to its own
// endpoint, /mcp/chatgpt, where what needs a plan names the pricing page
// instead. /mcp is unchanged for every client.

const store = new AsyncLocalStorage<{ checkout: boolean }>()

// Runs one MCP request with checkout on or off.
export function withCheckout<T>(checkout: boolean, run: () => T): T {
  return store.run({ checkout }, run)
}

// Outside an MCP request (the account page, a linked CLI), checkout is on.
export const checkoutOn = (): boolean => store.getStore()?.checkout ?? true
