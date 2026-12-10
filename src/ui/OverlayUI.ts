import type { SceneManager } from '../scene/SceneManager';

export function setupOverlayUI(sceneManager: SceneManager): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-toggle]');
  const state: Record<string, boolean> = {
    particles: true,
    bloom: true,
    parallax: true,
    sound: false,
  };

  buttons.forEach((btn) => {
    const key = btn.dataset.toggle;
    if (!key) return;

    btn.addEventListener('click', () => {
      state[key] = !state[key];
      btn.classList.toggle('is-active', state[key]);

      switch (key) {
        case 'particles':
          sceneManager.setParticlesEnabled(state[key]);
          break;
        case 'bloom':
          sceneManager.setBloomEnabled(state[key]);
          break;
        case 'parallax':
          sceneManager.setParallaxEnabled(state[key]);
          break;
        case 'sound':
          sceneManager.setSoundEnabled(state[key]);
          btn.textContent = state[key] ? 'Suara: On' : 'Suara: Off';
          break;
      }
    });
  });

  const resetBtn = document.getElementById('btn-reset-camera');
  resetBtn?.addEventListener('click', () => {
    sceneManager.resetCamera();
  });
}
