// Genie talks to our own /mcp as an ordinary MCP client: the same tools, checks and errors
// that Claude or Cursor get.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Some providers reject JSON Schema keywords they do not know. The MCP server still checks everything.
const UNSUPPORTED = new Set(['$schema', 'additionalProperties', 'exclusiveMinimum', 'exclusiveMaximum', 'default']);

function simplify(schema) {
  if (Array.isArray(schema)) return schema.map(simplify);
  if (schema === null || typeof schema !== 'object') return schema;
  const entries = Object.entries(schema).filter(([key]) => !UNSUPPORTED.has(key));
  return Object.fromEntries(
    entries.map(([key, value]) => [
      key,
      // Below "properties" the keys are field names, not keywords, so none is dropped.
      key === 'properties' ? Object.fromEntries(Object.entries(value).map(([name, field]) => [name, simplify(field)])) : simplify(value),
    ]),
  );
}

export async function connectTools({ url, token }) {
  const client = new Client({ name: 'genie', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
  const { tools } = await client.listTools();

  return {
    definitions: tools.map(({ name, description, inputSchema }) => ({
      type: 'function',
      function: { name, description, parameters: simplify(inputSchema) },
    })),
    names: new Set(tools.map((tool) => tool.name)),

    /** Returns `{ result }` or `{ error: { code, message } }`. Never throws for a refused call. */
    async call(name, args) {
      const response = await client.callTool({ name, arguments: args });
      if (!response.isError) return { result: response.structuredContent };
      const text = response.content[0]?.text ?? '';
      try {
        return { error: JSON.parse(text).error };
      } catch {
        return { error: { code: 'INVALID_INPUT', message: text } };
      }
    },
    close: () => client.close(),
  };
}
