import { crc32 } from 'node:zlib';

const encoder = new TextEncoder();
const flags = 0x0808; // UTF-8 filenames and a trailing data descriptor.
const dosDate = 0x21; // 1980-01-01, the first valid ZIP date.

function record(length, signature) {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  const u16 = (offset, value) => view.setUint16(offset, value, true);
  const u32 = (offset, value) => view.setUint32(offset, value, true);
  u32(0, signature);
  return { bytes, u16, u32 };
}

export function storeZip(files) {
  const entries = files.map(file => ({ ...file, nameBytes: encoder.encode(file.name) }));
  const centralSize = entries.reduce((sum, file) => sum + 46 + file.nameBytes.length, 0);
  const centralOffset = entries.reduce((sum, file) => sum + 46 + file.nameBytes.length + file.size, 0);
  const size = centralOffset + centralSize + 22;
  return { size, chunks: write() };

  async function* write() {
    let offset = 0;
    for (const entry of entries) {
      entry.offset = offset;
      const local = record(30 + entry.nameBytes.length, 0x04034b50);
      local.u16(4, 20);
      local.u16(6, flags);
      local.u16(12, dosDate);
      local.u16(26, entry.nameBytes.length);
      local.bytes.set(entry.nameBytes, 30);
      yield local.bytes;

      let checksum = 0;
      let emitted = 0;
      for await (const chunk of await entry.open()) {
        emitted += chunk.byteLength;
        if (emitted > entry.size) throw new Error(`ZIP input changed: ${entry.name}`);
        checksum = crc32(chunk, checksum);
        yield chunk;
      }
      if (emitted !== entry.size) throw new Error(`ZIP input changed: ${entry.name}`);
      entry.checksum = checksum;
      const descriptor = record(16, 0x08074b50);
      descriptor.u32(4, checksum);
      descriptor.u32(8, emitted);
      descriptor.u32(12, emitted);
      yield descriptor.bytes;
      offset += local.bytes.length + emitted + descriptor.bytes.length;
    }

    for (const entry of entries) {
      const central = record(46 + entry.nameBytes.length, 0x02014b50);
      central.u16(4, 20);
      central.u16(6, 20);
      central.u16(8, flags);
      central.u16(14, dosDate);
      central.u32(16, entry.checksum);
      central.u32(20, entry.size);
      central.u32(24, entry.size);
      central.u16(28, entry.nameBytes.length);
      central.u32(42, entry.offset);
      central.bytes.set(entry.nameBytes, 46);
      yield central.bytes;
    }
    const end = record(22, 0x06054b50);
    end.u16(8, entries.length);
    end.u16(10, entries.length);
    end.u32(12, centralSize);
    end.u32(16, centralOffset);
    yield end.bytes;
  }
}
