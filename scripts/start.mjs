import './check-node.mjs';
import { existsSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import http from 'node:http';
import { setup } from './setup.mjs';

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT 1024–65535 arasında olmalı.');
const next = 'node_modules/next/dist/bin/next';
if (!existsSync(next)) { console.error('Önce KURULUM.cmd dosyasını çalıştırın.'); process.exit(1); }
await setup();
if (!existsSync('.next/BUILD_ID')) {
  const result = spawnSync(process.execPath, [next, 'build', '--webpack'], { stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
  if (result.status !== 0) process.exit(result.status || 1);
}
console.log(`\nBu bilgisayarda: http://localhost:${port}`);
let interfaces = {};
try { interfaces = networkInterfaces(); } catch { console.log('Ofis adresi için ipconfig komutundaki IPv4 adresini kullanın.'); }
for (const addresses of Object.values(interfaces)) for (const address of addresses || []) {
  if (address.family === 'IPv4' && !address.internal) console.log(`Ofis ağındaki bilgisayarlar: http://${address.address}:${port}`);
}
console.log('Bu pencere açık kaldığı sürece uygulama çalışır. Durdurmak için Ctrl+C.\n');
const child = spawn(process.execPath, [next, 'start', '--hostname', '0.0.0.0', '--port', String(port)], { stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
let done = false;
child.on('exit', code => { done = true; process.exitCode = code || 0; });
child.on('error', error => { console.error(error.message); done = true; process.exitCode = 1; });
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
if (process.platform === 'win32') {
  let attempts = 0;
  const timer = setInterval(() => {
    if (done || ++attempts > 60) { clearInterval(timer); return; }
    const request = http.get(`http://localhost:${port}/giris`, response => {
      response.resume();
      if (response.statusCode === 200) { clearInterval(timer); spawn('cmd.exe', ['/c', 'start', '', `http://localhost:${port}`], { windowsHide: true }); }
    });
    request.setTimeout(1500, () => request.destroy()); request.on('error', () => {});
  }, 1000);
  timer.unref();
}
