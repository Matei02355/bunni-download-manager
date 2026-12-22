import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DownloadManager } from "../../src/main/download-manager.ts";

for (const status of [200, 403]) {
  test(`range probe 403 falls back once to a plain GET returning ${status}`, async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "bunni-range-"));
    const requests: string[] = [];
    const server = createServer((req, res) => {
      requests.push(`${req.method} ${req.headers.range ?? "plain"}`);
      if (req.method === "HEAD") {
        res.writeHead(200, { "Accept-Ranges": "bytes", "Content-Length": "4" }).end();
      } else if (req.headers.range || status === 403) {
        res.writeHead(403).end();
      } else {
        res.writeHead(200, { "Content-Length": "4" }).end("data");
      }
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
      url: `http://127.0.0.1:${addr.port}/file.bin`,
      segments: 8,
      startPaused: true,
    });
    assert.deepEqual(requests, ["HEAD plain", "GET bytes=0-0", "GET plain"]);
    if (status === 200) {
      assert.equal(record.status, "paused");
      assert.equal(record.totalBytes, 4);
    } else {
      assert.equal(record.status, "error");
      assert.match(record.error ?? "", /HTTP 403/);
    }
  });
}
