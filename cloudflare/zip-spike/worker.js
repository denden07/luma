import { WorkflowEntrypoint } from 'cloudflare:workers';
import { storeZip } from './store-zip.js';

const maxBytes = 20 * 1024 * 1024;
const fixtureKey = /^fixtures\/[a-zA-Z0-9_-]{1,60}\.(?:jpe?g|webp)$/;

export class ZipSpike extends WorkflowEntrypoint {
  async run(event, step) {
    const keys = event.payload?.keys;
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 10 ||
        keys.some(key => typeof key !== 'string' || !fixtureKey.test(key)) ||
        new Set(keys.map(key => key.toLowerCase())).size !== keys.length) {
      throw new Error('Provide 1 to 10 distinct JPEG or WebP fixture keys.');
    }
    const output = `exports/${encodeURIComponent(event.instanceId)}.zip`;
    const bucket = this.env.ZIP_SPIKE_BUCKET;
    return step.do('write fixture ZIP', { retries: { limit: 0, delay: '1 second' } }, async () => {
      let total = 0;
      const files = [];
      for (const key of keys) {
        const info = await bucket.head(key);
        if (!info || info.size === 0) throw new Error(`Missing or empty fixture: ${key}`);
        total += info.size;
        if (total > maxBytes) throw new Error('Fixture batch exceeds the 20 MiB trial ceiling.');
        files.push({
          name: key.slice('fixtures/'.length),
          size: info.size,
          async open() {
            const object = await bucket.get(key, { onlyIf: { etagMatches: info.etag } });
            if (!object?.body) throw new Error(`Fixture no longer matches the snapshot: ${key}`);
            return object.body;
          },
        });
      }
      const { size, chunks } = storeZip(files);
      const { readable, writable } = new FixedLengthStream(size);
      const source = ReadableStream.from(chunks);
      const controller = new AbortController();
      const pipe = source.pipeTo(writable, { signal: controller.signal });
      const put = bucket.put(output, readable, {
        httpMetadata: {
          contentType: 'application/zip',
          contentDisposition: 'attachment; filename="luma-zip-spike.zip"',
          cacheControl: 'private, no-store',
        },
      }).catch(error => {
        controller.abort(error);
        throw error;
      });
      await Promise.all([pipe, put]);
      return { key: output, count: keys.length, sourceBytes: total, archiveBytes: size };
    });
  }
}
