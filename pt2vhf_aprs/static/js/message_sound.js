/* v2.0.9 (pedido do Alex): som de mensagem nova à escolha (Configuração → Mensagens).
 * No Windows local o próprio programa toca o som (winsound, funciona com a janela na bandeja);
 * aqui o navegador toca no Linux, no macOS e em quem acessa pela rede, e o botão "Ouvir" toca a prévia.
 * A tabela é a mesma de MESSAGE_SOUNDS em aprs_service.py. Frequência 0 = pausa. */
(() => {
  'use strict';
  const SOUNDS = {
    beep: [[880, 120], [1175, 180]],
    chime: [[1047, 150], [1319, 150], [1568, 260]],
    bell: [[1568, 80], [0, 60], [1568, 80], [0, 60], [1568, 80]],
    radio: [[1200, 60], [0, 40], [1600, 90]],
    morse: [[700, 70], [0, 70], [700, 210], [0, 70], [700, 70]],
    soft: [[660, 220]],
  };
  const $ = selector => document.querySelector(selector);
  let ctx = null;
  let config = {};

  function play(name) {
    const tones = SOUNDS[name] || SOUNDS.beep;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!ctx) ctx = new AudioContextClass();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      let at = ctx.currentTime + 0.02;
      for (const [frequency, ms] of tones) {
        const seconds = ms / 1000;
        if (frequency > 0) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = name === 'soft' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(frequency, at);
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(0.12, at + 0.01);
          gain.gain.setValueAtTime(0.12, at + Math.max(0.011, seconds - 0.02));
          gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
          osc.connect(gain).connect(ctx.destination);
          osc.start(at);
          osc.stop(at + seconds + 0.01);
        }
        at += seconds;
      }
    } catch (_) { /* sem áudio no navegador */ }
  }

  function selected() {
    return $('#messageSoundSelect')?.value || config.notification_sound || 'beep';
  }

  function soundEnabled() {
    const box = document.querySelector('#configForm [name="sound_on_personal_message"]');
    return box ? box.checked : !!Number(config.sound_on_personal_message ?? 1);
  }

  // O programa no Windows já toca pelo sistema; tocar aqui também daria som dobrado.
  function nativePlayer() {
    const local = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(location.hostname);
    return local && /Windows/i.test(navigator.userAgent || '');
  }

  function init() {
    document.addEventListener('pt2vhf-config-loaded', event => {
      config = event.detail?.config || {};
      const select = $('#messageSoundSelect');
      if (select && config.notification_sound) select.value = config.notification_sound;
    });
    $('#messageSoundPreview')?.addEventListener('click', () => play(selected()));
    document.addEventListener('pt2vhf-personal-messages', event => {
      if (!(event.detail?.messages || []).length || !soundEnabled() || nativePlayer()) return;
      play(config.notification_sound || 'beep');
    });
  }

  window.pt2vhfMessageSound = { play, SOUNDS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
