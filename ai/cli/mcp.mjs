// Подключение к серверу ученика официальным клиентом MCP: так же к нему придёт любой чужой ассистент.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { limit, Stop } from "./world.mjs";

/** { tools, call(имя, аргументы) → { text, isError }, close }. key — ключ жильца, без него ассистент никому не принадлежит. */
export async function connect(url, key) {
  const client = new Client({ name: "lab", version: "1.0.0" });
  const headers = key ? { authorization: `Bearer ${key}` } : {};
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers } }));
    // Пока инструментов нет совсем, сервер не знает и команды «покажи инструменты».
    const tools = client.getServerCapabilities()?.tools ? (await client.listTools()).tools : [];
    return {
      tools,
      async call(name, args = {}) {
        try {
          const { content, isError = false } = await client.callTool({ name, arguments: args }, { timeout: limit(10_000) });
          return { text: content.map(({ text }) => text ?? "").join("\n"), isError };
        } catch (error) {
          return { text: error.message, isError: true };
        }
      },
      close: () => client.close(),
    };
  } catch (error) {
    throw new Stop(`Клиент MCP не смог подключиться к ${url}/mcp: ${error.message}`);
  }
}
