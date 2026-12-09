import os from 'node:os';

const BASE = 'http://169.254.169.254/latest';
let cache = null;

async function fetchT(url, opts = {}) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(500) });
  if (!res.ok) throw new Error(`IMDS ${res.status}`);
  return res.text();
}

export async function getInstanceInfo() {
  const hostname = os.hostname();
  if (cache) return { ...cache, hostname };
  try {
    const token = await fetchT(`${BASE}/api/token`, {
      method: 'PUT',
      headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' },
    });
    const headers = { 'X-aws-ec2-metadata-token': token };
    const [instanceId, az] = await Promise.all([
      fetchT(`${BASE}/meta-data/instance-id`, { headers }),
      fetchT(`${BASE}/meta-data/placement/availability-zone`, { headers }),
    ]);
    cache = { instanceId, az };
  } catch {
    cache = { instanceId: 'local', az: 'local' };
  }
  return { ...cache, hostname };
}
