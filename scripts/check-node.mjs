if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Bu uygulama Node.js 24 veya üstünü gerektirir. https://nodejs.org/en/download adresinden Node.js 24 kurun.');
  process.exit(1);
}
