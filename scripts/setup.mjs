import './check-node.mjs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { hasAdministrator, setAdministrator } from '../lib/local-auth.mjs';

export async function setup(reset = false) {
  if (hasAdministrator() && !reset) { console.log('Yönetici hesabı hazır.'); return; }
  if (!process.stdin.isTTY) throw new Error('Yönetici hesabını etkileşimli bir terminalde KURULUM.cmd ile oluşturun.');
  let hidden = false;
  const output = new Writable({ write(chunk, encoding, done) { if (!hidden) process.stdout.write(chunk, encoding); done(); } });
  output.isTTY = process.stdout.isTTY;
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  async function secret(label) { process.stdout.write(label); hidden = true; try { return await rl.question(''); } finally { hidden = false; process.stdout.write('\n'); } }
  try {
    console.log(reset ? 'Yönetici şifresini değiştirin. Açık oturumlar kapatılır.' : 'İlk kurulum: ofis yönetici hesabını belirleyin.');
    const username = await rl.question('Kullanıcı adı (örn. olcay): ');
    const password = await secret('Şifre (en az 12 karakter; yazarken görünmez): ');
    const again = await secret('Şifre tekrar: ');
    if (password !== again) throw new Error('Şifreler aynı değil.');
    setAdministrator(username, password);
    console.log('Yönetici hesabı kaydedildi. Şifre kaynak koda yazılmaz.');
  } finally { rl.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await setup(process.argv.includes('--reset')); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
