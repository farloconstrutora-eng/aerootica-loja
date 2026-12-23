/* Aero Ótica — cena three.js do modelo 3D da a001 (FARLO-189). Módulo: só é carregado por js/fx/modelo3d.js.
   Luz, tone mapping e câmera seguem a receita da Fern (FARLO-188), calibrada para a cor da lente ficar igual
   aos renders do giro: RoomEnvironment (PMREM 0,04) + DirectionalLight branca 1,2 em (-1; 1,5; 1,5),
   NeutralToneMapping, fundo transparente sobre o #f5f5f4 do palco, câmera fov 22° em (0; 0,108; 0,509).

   Movimento: com mouse, a armação "olha" de leve para o ponteiro (±20° em Y, ±8° em X, com amortecimento) e,
   quando o mouse sai do topo, volta devagar para a frente. Sem mouse (celular), um balanço lento automático.
   Sempre com uma respiração sutil (sobe e desce 1,2 mm). Só transform da cena; nada mexe no layout.
   Fora da tela ou com a aba escondida, para de desenhar. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const GRAU = Math.PI / 180;
const MAX_Y = 20 * GRAU, MAX_X = 8 * GRAU;
/* renders do giro (2200 × 1024): fov de 22° na LARGURA (Blender, sensor na horizontal) */
const FOV_QUADRO = 22;

/* sombra de contato: elipse desfocada desenhada num canvas pequeno, num plano deitado embaixo da armação */
function texturaSombra() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(0,0,0,0.55)");
  gr.addColorStop(0.45, "rgba(0,0,0,0.22)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function montar(el, o) {
  return new Promise((resolve, reject) => {
    const tela = document.createElement("canvas");
    tela.className = "fx-3d__tela";
    tela.setAttribute("aria-hidden", "true");

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: tela, alpha: true, antialias: true, powerPreference: "low-power" });
    } catch (e) { reject(e); return; }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture;
    room.dispose?.();
    pmrem.dispose();
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(-1, 1.5, 1.5);
    scene.add(key);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
    camera.position.set(0, 0.108, 0.509);
    camera.lookAt(0, 0, 0);

    /* pivô na frente da armação (a origem do .glb fica no meio da profundidade) */
    /* base: desce 6 mm para a armação e a sombra ficarem na mesma altura do quadro giro-00 */
    const base = new THREE.Group();
    base.position.y = -0.006;
    scene.add(base);
    const pivo = new THREE.Group();
    base.add(pivo);

    const somTex = texturaSombra();
    const sombra = new THREE.Mesh(
      new THREE.PlaneGeometry(0.27, 0.09),
      new THREE.MeshBasicMaterial({ map: somTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0.55 })
    );
    sombra.rotation.x = -Math.PI / 2;
    sombra.position.set(0, -0.036, -0.03);
    sombra.renderOrder = -1;
    base.add(sombra);

    /* ---------- tamanho: enquadra como o giro (contain do quadro 2200 × 1024 no palco) ---------- */
    let W = 0, H = 0;
    function medir() {
      const r = el.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      if (w === W && h === H) return;
      W = w; H = h;
      renderer.setSize(W, H, false);
      const k = Math.min(W / o.quadro.w, H / o.quadro.h), hq = o.quadro.h * k;
      const meioV = Math.atan(Math.tan((FOV_QUADRO / 2) * GRAU) * o.quadro.h / o.quadro.w); /* metade do fov vertical do quadro */
      camera.fov = 2 * Math.atan(Math.tan(meioV) * (H / hq)) / GRAU;
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      sujo = true;
    }

    /* ---------- movimento ---------- */
    let alvoX = 0, alvoY = 0, rotX = 0, rotY = 0, dentro = false, sujo = true;
    const alvo = o.alvo;
    function aoMover(e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const r = alvo.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      alvoY = Math.max(-1, Math.min(1, nx)) * MAX_Y; /* mouse à direita: a frente vira para a direita */
      alvoX = Math.max(-1, Math.min(1, ny)) * MAX_X; /* mouse em cima: a frente levanta */
      dentro = true;
    }
    function aoSair() { dentro = false; alvoX = 0; alvoY = 0; }
    if (o.mouse) {
      alvo.addEventListener("pointermove", aoMover, { passive: true });
      alvo.addEventListener("pointerleave", aoSair, { passive: true });
    }

    /* ---------- laço: só desenha com o palco na tela e a aba visível ---------- */
    let visivel = true, raf = 0, ultimo = 0, t = 0, morto = false, pronto = false, modelo = null;
    const amostras = [];
    function quadro(agora) {
      raf = 0;
      if (morto || !visivel || document.hidden) return;
      const dt = ultimo ? Math.min(0.1, (agora - ultimo) / 1000) : 1 / 60;
      ultimo = agora;
      t += dt;
      /* desempenho: mede os primeiros quadros; se a média passar de ~30 ms, volta para o giro de imagens */
      if (pronto && amostras.length < 90) {
        amostras.push(dt);
        if (amostras.length === 90 && !o.forcar) {
          const med = amostras.slice(20).reduce((a, b) => a + b, 0) / 70;
          if (med > 0.034) { o.aoFalhar && o.aoFalhar("lento"); return; }
        }
      }
      let tx = alvoX, ty = alvoY;
      if (!o.mouse) { /* celular: balanço lento e automático */
        ty = Math.sin(t * (2 * Math.PI / 9)) * 14 * GRAU;
        tx = Math.sin(t * (2 * Math.PI / 13) + 1) * 4 * GRAU;
      }
      /* amortecimento: segue o mouse em ~0,25 s; volta para a frente devagar (~0,8 s) */
      const k = o.mouse && !dentro ? 1.6 : (o.mouse ? 5 : 3);
      const a = 1 - Math.exp(-dt * k);
      rotX += (tx - rotX) * a;
      rotY += (ty - rotY) * a;
      pivo.rotation.set(rotX, rotY, 0);
      /* respiração: sobe e desce 1,2 mm em 6 s, com um leve balanço */
      pivo.position.y = Math.sin(t * (2 * Math.PI / 6)) * 0.0012;
      pivo.rotation.z = Math.sin(t * (2 * Math.PI / 7.5)) * 0.4 * GRAU;
      sombra.material.opacity = 0.55 - pivo.position.y * 60;
      renderer.render(scene, camera);
      pedir();
    }
    function pedir() { if (!raf && !morto) raf = requestAnimationFrame(quadro); }

    const io = new IntersectionObserver((es) => {
      visivel = es.some((e) => e.isIntersecting);
      ultimo = 0;
      if (visivel) pedir();
    });
    function aoAba() { ultimo = 0; if (!document.hidden) pedir(); }
    document.addEventListener("visibilitychange", aoAba);
    const ro = window.ResizeObserver ? new ResizeObserver(() => { medir(); pedir(); }) : null;
    if (!ro) window.addEventListener("resize", medir);
    tela.addEventListener("webglcontextlost", (e) => { e.preventDefault(); o.aoFalhar && o.aoFalhar("contexto"); });

    function destruir() {
      if (morto) return;
      morto = true;
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      if (ro) ro.disconnect(); else window.removeEventListener("resize", medir);
      document.removeEventListener("visibilitychange", aoAba);
      alvo.removeEventListener("pointermove", aoMover);
      alvo.removeEventListener("pointerleave", aoSair);
      scene.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
        if (n.material) [].concat(n.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });
      });
      if (scene.environment) scene.environment.dispose();
      draco.dispose();
      renderer.dispose();
      if (tela.parentNode) tela.parentNode.removeChild(tela);
    }

    /* ---------- carrega o .glb (Draco) ---------- */
    const draco = new DRACOLoader().setDecoderPath(o.draco).setDecoderConfig({ type: "wasm" });
    new GLTFLoader().setDRACOLoader(draco).load(o.glb, (g) => {
      if (morto) return;
      modelo = g.scene;
      modelo.position.z = -0.075;
      pivo.add(modelo);
      el.appendChild(tela);
      medir();
      /* compila os shaders antes de mostrar, para não engasgar na primeira volta */
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      io.observe(el);
      if (ro) ro.observe(el);
      pronto = true;
      pedir();
      resolve({
        tela,
        destruir,
        /* para a conferência (Playwright): ângulos atuais em graus */
        estado: () => ({ rotX: rotX / GRAU, rotY: rotY / GRAU, visivel, w: W, h: H, fov: camera.fov, dpr: renderer.getPixelRatio() })
      });
    }, undefined, (err) => { destruir(); reject(err || new Error("glb")); });
  });
}
