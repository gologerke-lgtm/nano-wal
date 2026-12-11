const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { NanoWAL } = require("./wal");

test("NanoWAL recovers valid state and discards torn/corrupted tail records", () => {
  const logPath = path.join(os.tmpdir(), `nano-wal-${Date.now()}.log`);
  const wal = new NanoWAL(logPath);
  wal.put("k1", "v1");
  wal.put("k2", { nested: true });
  wal.del("k1");

  fs.appendFileSync(logPath, '{"seq":4,"op":"PUT","key":"k3","val":123,"crc":"00000000"}\n');
  fs.appendFileSync(logPath, '{"seq":5,"op":"PUT","broken_json');

  const restored = new NanoWAL(logPath).recover();
  assert.equal(restored.get("k1"), undefined);
  assert.deepEqual(restored.get("k2"), { nested: true });
  assert.equal(restored.get("k3"), undefined);
  assert.equal(restored.corruptedRecords, 2);

  const liveCount = restored.compact();
  assert.equal(liveCount, 1);
  const afterCompact = new NanoWAL(logPath).recover();
  assert.equal(afterCompact.corruptedRecords, 0);
  assert.deepEqual(afterCompact.get("k2"), { nested: true });

  fs.unlinkSync(logPath);
});
