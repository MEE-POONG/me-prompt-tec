import { setTimeout as delay } from 'node:timers/promises';

let url;
try {
  url = new URL(process.env.HTTPS_HEALTH_URL);
  if (url.protocol !== 'https:' || url.pathname !== '/api/health' ||
      url.username || url.password || url.hash || url.search) {
    throw new Error('Invalid health URL');
  }
} catch {
  console.error('Set HTTPS_HEALTH_URL to the public HTTPS /api/health URL.');
  process.exit(1);
}

if (process.argv[2] === '--validate') process.exit(0);

const release = process.env.GITHUB_SHA;
if (!release) {
  console.error('Set GITHUB_SHA to the release expected from the health endpoint.');
  process.exit(1);
}

const maxAttempts = 12;
for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  try {
    const response = await fetch(url, {
      redirect: 'error',
      headers: { 'Cache-Control': 'no-cache' },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`);

    const body = await response.json();
    if (body?.status !== 'ok') throw new Error('Health status is not ok');
    if (body.release !== release) throw new Error('Health endpoint returned a different release');

    console.log(`HTTPS health gate passed for ${release}.`);
    process.exit(0);
  } catch (error) {
    const detail = error.cause?.code || error.message;
    console.error(`HTTPS health check ${attempt}/${maxAttempts}: ${detail}`);
    if (attempt < maxAttempts) await delay(5000);
  }
}

process.exitCode = 1;
