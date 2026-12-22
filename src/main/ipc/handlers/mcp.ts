/**
 * MCP 资产 IPC
 *
 * 文件库的扫描与读写都在 mcp/catalog；本层只负责选择框与打开配置文件。
 */

import {
  deleteMcpServer,
  getMcpServer,
  importMcpFromPath,
  importMcpServers,
  listMcpServers,
  saveMcpDefinition,
  saveMcpServer,
} from "../../mcp/catalog";
import { testMcpConnection } from "../../mcp/probe";
import { handle } from "../register";
import { pickPaths, revealPath } from "../nativeUi";
import { t } from "../../i18n";

export function registerMcpHandlers(): void {
  handle("mcp:list", () => listMcpServers());

  handle("mcp:create", ({ draft }) => saveMcpServer(null, draft));

  handle("mcp:saveDefinition", ({ id, name, definition }) =>
    saveMcpDefinition(id, name, definition),
  );

  handle("mcp:delete", ({ id }) => deleteMcpServer(id));

  handle("mcp:import", ({ json }) => importMcpServers(json));

  handle("mcp:importFile", async () => {
    const picked = await pickPaths({
      title: t("assets.mcp.dialog.pickConfig"),
      properties: ["openFile"],
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!picked) return { ok: true, imported: [] };
    return importMcpFromPath(picked[0]);
  });

  handle("mcp:reveal", async ({ id }) => {
    const asset = await getMcpServer(id);
    if (!asset) return false;
    return revealPath(asset.path);
  });

  handle("mcp:test", ({ name, definition }) => testMcpConnection(name, definition));
}
