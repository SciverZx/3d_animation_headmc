import './style.css';
import { SceneManager } from './scene/SceneManager';
import { setupOverlayUI } from './ui/OverlayUI';

const canvas = document.getElementById('webgl-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('WebGL canvas #webgl-canvas not found');
}

const sceneManager = new SceneManager(canvas);
setupOverlayUI(sceneManager);

window.addEventListener('beforeunload', () => {
  sceneManager.dispose();
});
