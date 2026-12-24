// Vigia o jogo enquanto o ModHub está aberto (com ou sem janela), não importa
// quem abriu o jogo: ModHub, Steam ou atalho.
const fs = require('fs');
const path = require('path');

class GameWatch {
  /**
   * isOpen(): o jogo está aberto agora?
   * misses: quantos "não" seguidos valem como fechado (a Steam pode abrir o
   * jogo, fechar e abrir de novo).
   */
  constructor({ isOpen, onOpen = () => {}, onClose = () => {}, log = () => {}, interval = 4000, misses = 3, timeout = 15_000 }) {
    Object.assign(this, { isOpen, onOpen, onClose, log, interval, misses, timeout });
    this.playing = false;
    this.missed = 0;
  }

  start() {
    if (this.timer) return;
    const loop = async () => {
      await this.check();
      this.timer = setTimeout(loop, this.interval);
    };
    this.timer = setTimeout(loop, this.interval);
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  async check() {
    let open;
    try {
      // Uma verificação travada não pode parar o vigia para sempre.
      let t;
      open = await Promise.race([this.isOpen(), new Promise((_, no) => (t = setTimeout(() => no(new Error('verificação demorou')), this.timeout)))]).finally(() => clearTimeout(t));
    } catch (err) {
      this.log(`erro ao verificar o jogo: ${err.message}`);
      return;
    }
    if (open) {
      this.missed = 0;
      if (this.playing) return;
      this.playing = true;
      this.log('jogo aberto');
      await this.call(this.onOpen);
    } else if (this.playing && ++this.missed >= this.misses) {
      this.playing = false;
      this.missed = 0;
      this.log('jogo fechado');
      await this.call(this.onClose);
    }
  }

  async call(fn) {
    try {
      await fn();
    } catch (err) {
      this.log(`erro: ${err.stack || err.message}`);
    }
  }
}

/** Registro curto de texto (só as últimas linhas). */
function diary(file, max = 400) {
  return (text) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
      fs.writeFileSync(file, `${[...old, `${new Date().toISOString()} ${text}`].slice(-max).join('\n')}\n`);
    } catch {
      /* registro é opcional */
    }
  };
}

module.exports = { GameWatch, diary };
