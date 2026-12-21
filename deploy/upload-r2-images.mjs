import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const imageTypes = {
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.webp': 'image/webp',
};

async function imageFiles(root, directory, excludedRootDirectories = new Set()) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (directory === root && excludedRootDirectories.has(entry.name)) continue;
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink in image directory: ${path}`);
    if (entry.isDirectory()) files.push(...await imageFiles(root, path, excludedRootDirectories));
    else if (entry.isFile() && imageTypes[extname(entry.name).toLowerCase()]) {
      files.push({ path, name: relative(root, path).split(sep).join('/') });
    }
  }
  return files;
}

export async function uploadImages({ root, release, bucket, client, publicBaseUrl, origins, fetchImage = fetch }) {
  if (!/^[a-f0-9]{12}-[a-f0-9]{12}$/.test(release)) throw new Error('Invalid release identifier');
  if (!bucket || !publicBaseUrl || !origins.length) throw new Error('R2 bucket, public URL and HTTPS app origin are required');
  const sourceImages = await imageFiles(root, root, new Set(['.git', 'node_modules', 'dist', 'uploads']));
  const dist = join(root, 'dist');
  const builtImages = await imageFiles(dist, dist);
  if (!sourceImages.length || !builtImages.length) throw new Error('Source and built image files are required');

  const prefix = `codebase/${release}`;
  const files = [...sourceImages.map(file => ({ ...file, name: `source/${file.name}`, verify: false })),
    ...builtImages.map(file => ({ ...file, verify: true }))];
  console.log(`Uploading ${files.length} codebase images to R2 under ${prefix}.`);
  for (const [index, file] of files.entries()) {
    const body = await readFile(file.path);
    const key = `${prefix}/${file.name}`;
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: imageTypes[extname(file.name).toLowerCase()],
      CacheControl: 'public, max-age=31536000, immutable',
      IfNoneMatch: '*',
    }), { abortSignal: AbortSignal.timeout(30000) });
    if (file.verify) {
      for (const origin of origins) {
        const url = new URL(`/${key}`, publicBaseUrl);
        const response = await fetchImage(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error(`Public R2 image check failed: ${url} (HTTP ${response.status})`);
        const allowedOrigin = response.headers.get('access-control-allow-origin');
        if (allowedOrigin !== origin && allowedOrigin !== '*') throw new Error(`R2 CORS does not allow ${origin} for ${url}`);
        if (!Buffer.from(await response.arrayBuffer()).equals(body)) throw new Error(`Public R2 image content differs: ${url}`);
      }
    }
    if ((index + 1) % 5 === 0 || index + 1 === files.length) console.log(`Processed ${index + 1}/${files.length} images.`);
  }
  console.log(`Uploaded ${sourceImages.length} source images and ${builtImages.length} built images.`);
}

async function main() {
  const { STORAGE_PROVIDER, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL } = process.env;
  if (STORAGE_PROVIDER !== 'r2' || !R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error('R2 storage credentials are required to upload codebase images');
  }
  const origins = (process.env.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim()).filter(value => value.startsWith('https://'));
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
  await uploadImages({
    root: process.cwd(), release: process.argv[2], bucket: R2_BUCKET, client, publicBaseUrl: R2_PUBLIC_BASE_URL, origins,
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(`Codebase image upload failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
