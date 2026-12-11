# NanoWAL — Zero-Dependency Node.js Write-Ahead Log & Storage Engine

A crash-recoverable append-only Write-Ahead Log (WAL) and in-memory key-value storage engine built in pure Node.js with IEEE 802.3 CRC32 integrity verification and atomic log compaction.

## Architecture & Modules
- **Storage & Recovery Engine (`wal.js`)**: Append-only mutation log (`PUT` / `DEL`), CRC32 checksum validation on replay, torn-write isolation, and atomic `.tmp` rename compaction.
- **Automated Regression Suite (`wal.test.js`)**: `node:test` verification simulating corrupted CRC frames, partial crash writes, and post-compaction recovery.
