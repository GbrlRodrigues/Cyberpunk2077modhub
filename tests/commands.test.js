const test = require('node:test');
const assert = require('node:assert');
const { parseCommands, suggestFromDescription } = require('../electron/core/commands');

test('separa comandos de console, atalhos e notas', () => {
  const r = parseCommands(`
Como usar:
F5 - Abrir o menu do mod
Ctrl + X: ativar modo foto
Toggle flashlight: L
Press Numpad 5 to reset the camera.
Add money:
Game.AddToInventory("Items.money", 100000)
Game.AddToInventory("Items.Preset_Overture_Kerry", 1) -- Overture do Kerry
Requer o CET 1.30 ou mais novo.
`);
  assert.deepStrictEqual(r.hotkeys, [
    { keys: 'F5', desc: 'Abrir o menu do mod' },
    { keys: 'Ctrl + X', desc: 'ativar modo foto' },
    { keys: 'L', desc: 'Toggle flashlight' },
    { keys: 'Numpad 5', desc: 'reset the camera' },
  ]);
  assert.deepStrictEqual(r.console, [
    { code: 'Game.AddToInventory("Items.money", 100000)', desc: 'Add money' },
    { code: 'Game.AddToInventory("Items.Preset_Overture_Kerry", 1)', desc: 'Overture do Kerry' },
  ]);
  assert.match(r.notes, /Requer o CET/);
});

test('linhas comuns não viram atalho', () => {
  const r = parseCommands('Instalação - extraia na pasta do jogo\nVersão 2.0 - suporte ao patch');
  assert.strictEqual(r.hotkeys.length, 0);
});

test('sugestões vêm de blocos [code] da descrição do Nexus', () => {
  const s = suggestFromDescription('[b]Commands[/b]<br />[code]Game.AddToInventory(&quot;Items.money&quot;, 5000)[/code]<br />[b]F2[/b] - open menu');
  assert.deepStrictEqual(s.console, [{ code: 'Game.AddToInventory("Items.money", 5000)', desc: '' }]);
  assert.deepStrictEqual(s.hotkeys, [{ keys: 'F2', desc: 'open menu' }]);
});
