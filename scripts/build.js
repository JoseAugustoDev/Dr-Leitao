const { spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');

const arquivos = ['servidor/index.js', 'servidor/app.js', 'servidor/migrate.js', 'servidor/interpretar-voz.js', 'incremento/app.js', 'incremento/regras.js', 'incremento/voz.js'];
for (const arquivo of arquivos) {
  if (!existsSync(arquivo)) throw new Error(`Arquivo ausente: ${arquivo}`);
  const resultado = spawnSync(process.execPath, ['--check', arquivo], { stdio: 'inherit' });
  if (resultado.status !== 0) process.exit(resultado.status || 1);
}
for (const arquivo of ['incremento/index.html', 'incremento/estilo.css']) {
  if (!existsSync(arquivo)) throw new Error(`Arquivo ausente: ${arquivo}`);
}
console.log('Build concluído: sintaxe e arquivos da aplicação verificados.');
