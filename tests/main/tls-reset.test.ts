import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DownloadManager } from "../../src/main/download-manager.ts";

test("a persistent TLS reset gets only one extra GET handshake", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "bunni-tls-"));
  let attempts = 0;
  const server = createServer((socket) => {
    attempts++;
    socket.once("data", () => socket.destroy());
  });
  const manager = new DownloadManager({ dataDir: dir, downloadDir: dir });
  t.after(async () => {
    server.close();
    await manager.shutdown();
    await rm(dir, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  await manager.init();
  const record = await manager.add({
    url: `https://127.0.0.1:${addr.port}/file.bin`,
    startPaused: true,
  });
  assert.equal(record.status, "error");
  assert.equal(attempts, 3); // HEAD, range GET, fresh range GET
});
