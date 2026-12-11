const fs = require("node:fs");
const path = require("node:path");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(str) {
  const buf = Buffer.from(str, "utf8");
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

class NanoWAL {
  constructor(filePath) {
    this.filePath = filePath;
    this.memtable = new Map();
    this.seq = 0;
    this.corruptedRecords = 0;
  }

  static computeChecksum(seq, op, key, val) {
    return crc32(`${seq}:${op}:${key}:${JSON.stringify(val ?? null)}`);
  }

  recover() {
    this.memtable.clear();
    this.seq = 0;
    this.corruptedRecords = 0;
    if (!fs.existsSync(this.filePath)) return this;

    const lines = fs.readFileSync(this.filePath, "utf8").split("\n").filter(Boolean);
    for (const line of lines) {
      try {
        const rec = JSON.parse(line);
        const expected = NanoWAL.computeChecksum(rec.seq, rec.op, rec.key, rec.val);
        if (rec.crc !== expected) {
          this.corruptedRecords++;
          continue;
        }
        this.seq = Math.max(this.seq, rec.seq);
        if (rec.op === "PUT") this.memtable.set(rec.key, rec.val);
        if (rec.op === "DEL") this.memtable.delete(rec.key);
      } catch {
        this.corruptedRecords++;
      }
    }
    return this;
  }

  append(op, key, val = null) {
    this.seq += 1;
    const crc = NanoWAL.computeChecksum(this.seq, op, key, val);
    const record = JSON.stringify({ seq: this.seq, op, key, val, crc }) + "\n";
    fs.appendFileSync(this.filePath, record, "utf8");
    if (op === "PUT") this.memtable.set(key, val);
    if (op === "DEL") this.memtable.delete(key);
    return this.seq;
  }

  put(key, val) {
    return this.append("PUT", key, val);
  }

  del(key) {
    return this.append("DEL", key, null);
  }

  get(key) {
    return this.memtable.get(key);
  }

  compact() {
    const tmpPath = `${this.filePath}.tmp`;
    const lines = [];
    for (const [key, val] of this.memtable.entries()) {
      this.seq += 1;
      const crc = NanoWAL.computeChecksum(this.seq, "PUT", key, val);
      lines.push(JSON.stringify({ seq: this.seq, op: "PUT", key, val, crc }));
    }
    fs.writeFileSync(tmpPath, lines.length ? lines.join("\n") + "\n" : "", "utf8");
    fs.renameSync(tmpPath, this.filePath);
    return lines.length;
  }
}

if (require.main === module) {
  const demoLog = path.join(__dirname, "demo.wal");
  if (fs.existsSync(demoLog)) fs.unlinkSync(demoLog);

  const db = new NanoWAL(demoLog);
  db.put("account:alice", { balance: 1200, currency: "USD" });
  db.put("account:bob", { balance: 250, currency: "USD" });
  db.put("account:alice", { balance: 900, currency: "USD" });
  db.del("account:bob");

  // Simulate a torn crash write at the tail of the log
  fs.appendFileSync(demoLog, '{"seq":5,"op":"PUT","key":"corrupt","val":999,"crc":"deadbeef"}\n');

  const recovered = new NanoWAL(demoLog).recover();
  console.log("Recovered Keys:", Object.fromEntries(recovered.memtable));
  console.log("Corrupted Tail Records Discarded:", recovered.corruptedRecords);
  console.log("Compacted Live Entries:", recovered.compact());
  fs.unlinkSync(demoLog);
}

module.exports = { NanoWAL, crc32 };
