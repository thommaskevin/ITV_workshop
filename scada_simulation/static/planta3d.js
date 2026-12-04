/**
 * Planta 3D interativa (Three.js) — lê o estado de window.__estado a cada quadro.
 *   - arraste: girar · roda: zoom · botão direito: mover
 *   - clique em bomba/válvula: abre o painel de comando (window.abrirDialogo)
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// ----------------------------------------------------------------------
//  Geometria da planta (unidades ≈ metros)
// ----------------------------------------------------------------------
const Y = 0.9;                       // altura do eixo das tubulações
const R = 0.17;                      // raio das tubulações
const TQ = { r: 1.8, y0: 1.6, h: 5 };// tanque TQ-01
const Y_ENTRADA = 5.8;               // altura da tubulação de entrada
const MX = 3.2, PX = 5.0, HX = 8.0;  // coletor de sucção, bombas, coletor de descarga
const PZ = { 'P-101': 2.2, 'P-102': -2.2 };
const X_ENTRADA = -9, X_FIM = 17.5;
const XV1_X = -5.5, XV2_X = 12.5;

const VISTAS = {
  geral:  { pos: [4, 13, 21],   alvo: [4, 2.2, 0] },
  tanque: { pos: [-4, 8, 11],   alvo: [0.8, 3.6, 0] },
  bombas: { pos: [8.5, 8.5, 9], alvo: [5.8, 1.6, 0] },
  saida:  { pos: [15, 6.5, 9],  alvo: [12, 1.4, 0] },
  topo:   { pos: [4, 32, 0.1],  alvo: [4, 0, 0] },
};

const COR_BOMBA = { LIGADA: 0x2e9e63, DESLIGADA: 0x5b6b7b, FALHA: 0xb33a3a };
const COR_VALV  = { ABERTA: 0x2ecc71, FECHADA: 0x56626f };

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.4, ...o });
const sombra = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

function cilindroEntre(a, b, r, material) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 18), material);
  m.position.copy(va).add(vb).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return sombra(m);
}

function rotulo(titulo, classe = '') {
  const el = document.createElement('div');
  el.className = 'lbl3d ' + classe;
  el.innerHTML = '<span class="t"></span><span class="v"></span>';
  el.querySelector('.t').textContent = titulo;
  const obj = new CSS2DObject(el);
  obj.userData = { el, t: el.querySelector('.t'), v: el.querySelector('.v') };
  return obj;
}

function texturaManometro() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext && c.getContext('2d');
  if (!g) return null;
  const ang = (v) => ((-135 + (v / 10) * 270) - 90) * Math.PI / 180;
  g.fillStyle = '#f2f4f6'; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
  const arco = (v0, v1, cor) => { g.strokeStyle = cor; g.lineWidth = 14; g.beginPath(); g.arc(128, 128, 104, ang(v0), ang(v1)); g.stroke(); };
  arco(6.5, 8, '#f5a623'); arco(8, 10, '#ff4d4f');
  g.strokeStyle = '#222'; g.fillStyle = '#222'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 22px sans-serif';
  for (let v = 0; v <= 10; v += 1) {
    const a = ang(v), c0 = Math.cos(a), s0 = Math.sin(a), maior = v % 2 === 0;
    g.lineWidth = maior ? 4 : 2;
    g.beginPath(); g.moveTo(128 + c0 * (maior ? 86 : 92), 128 + s0 * (maior ? 86 : 92)); g.lineTo(128 + c0 * 98, 128 + s0 * 98); g.stroke();
    if (maior) g.fillText(String(v), 128 + c0 * 66, 128 + s0 * 66);
  }
  g.font = 'bold 20px sans-serif'; g.fillText('bar', 128, 190);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Partículas que percorrem um trecho de tubulação quando há fluxo
const _dummy = new THREE.Object3D();
const _geoPart = new THREE.SphereGeometry(0.215, 12, 10);
const _matPart = new THREE.MeshBasicMaterial({ color: 0x7fd4ff });
class Fluxo {
  constructor(a, b) {
    this.a = new THREE.Vector3(...a); this.b = new THREE.Vector3(...b);
    this.len = this.a.distanceTo(this.b);
    this.n = Math.max(3, Math.round(this.len / 1.1));
    this.mesh = new THREE.InstancedMesh(_geoPart, _matPart, this.n);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  atualizar(t, ligado) {
    this.mesh.visible = !!ligado;
    if (!ligado) return;
    for (let i = 0; i < this.n; i++) {
      const u = (((t * 2.4) / this.len) + i / this.n) % 1;
      _dummy.position.lerpVectors(this.a, this.b, u);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

function hitBox(w, h, d, y = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  m.position.y = y;
  return m;
}

function lampada(mesh, estado, t) {
  const m = mesh.material;
  if (estado === 'FALHA') {
    m.color.setHex(0xff4d4f); m.emissive.setHex(0xff2020); m.emissiveIntensity = Math.sin(t * 8) > 0 ? 2.2 : 0.2;
  } else if (estado === 'LIGADA' || estado === 'ABERTA') {
    m.color.setHex(0x2ecc71); m.emissive.setHex(0x2ecc71); m.emissiveIntensity = 1.8;
  } else {
    m.color.setHex(0x39434d); m.emissive.setHex(0x000000); m.emissiveIntensity = 0;
  }
}

// ----------------------------------------------------------------------
//  Construção da cena (independente de renderer, para poder ser testada)
// ----------------------------------------------------------------------
export function criarCena() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1116);
  scene.fog = new THREE.Fog(0x0b1116, 50, 110);

  // Iluminação
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a3642, 1.5));
  const sol = new THREE.DirectionalLight(0xffffff, 2.8);
  sol.position.set(14, 22, 12); sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -0.0005;
  Object.assign(sol.shadow.camera, { left: -24, right: 24, top: 18, bottom: -18, near: 1, far: 80 });
  sol.shadow.camera.updateProjectionMatrix();
  sol.target.position.set(4, 0, 0);
  scene.add(sol, sol.target);
  const luzFria = new THREE.PointLight(0x4aa3ff, 60, 45); luzFria.position.set(-8, 6, 8); scene.add(luzFria);

  // Piso
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x1a2530, roughness: 0.95, metalness: 0 }));
  piso.rotation.x = -Math.PI / 2; piso.receiveShadow = true; scene.add(piso);
  const grade = new THREE.GridHelper(120, 120, 0x22303c, 0x18212a); grade.position.y = 0.03; scene.add(grade);
  const laje = new THREE.Mesh(new THREE.BoxGeometry(32, 0.2, 11), mat(0x2c3a48, { metalness: 0.1, roughness: 0.9 }));
  laje.position.set(4, -0.09, 0); laje.receiveShadow = true; scene.add(laje);

  // --------------------------------------------------------------- tubulações
  const matTubo = mat(0x7d8b99, { metalness: 0.75, roughness: 0.32 });
  const tubos = new THREE.Group(); scene.add(tubos);
  const seg = (a, b) => tubos.add(cilindroEntre(a, b, R, matTubo));
  const junta = (p) => { const s = new THREE.Mesh(new THREE.SphereGeometry(R * 1.12, 16, 12), matTubo); s.position.set(...p); tubos.add(sombra(s)); };
  const flange = (p, eixo) => {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.9, R * 1.9, 0.09, 24), mat(0x5d6a77));
    f.position.set(...p); if (eixo === 'x') f.rotation.z = Math.PI / 2; tubos.add(sombra(f));
  };
  seg([X_ENTRADA, Y_ENTRADA, 0], [-TQ.r, Y_ENTRADA, 0]); flange([X_ENTRADA, Y_ENTRADA, 0], 'x');
  seg([0, TQ.y0 - 0.3, 0], [0, Y, 0]); junta([0, Y, 0]);
  seg([0, Y, 0], [MX, Y, 0]); junta([MX, Y, 0]);
  seg([MX, Y, PZ['P-102']], [MX, Y, PZ['P-101']]);
  seg([HX, Y, PZ['P-102']], [HX, Y, PZ['P-101']]);
  for (const z of Object.values(PZ)) {
    seg([MX, Y, z], [PX - 0.6, Y, z]); seg([PX + 0.6, Y, z], [HX, Y, z]);
    junta([MX, Y, z]); junta([HX, Y, z]);
  }
  junta([HX, Y, 0]);
  seg([HX, Y, 0], [X_FIM, Y, 0]); flange([X_FIM, Y, 0], 'x');

  // suportes
  const matSup = mat(0x3a4652, { metalness: 0.4 });
  const suporte = (x, y0, y1, z = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.28, y1 - y0, 0.28), matSup);
    m.position.set(x, (y0 + y1) / 2, z); scene.add(sombra(m));
  };
  [X_ENTRADA + 1, -3.4].forEach(x => suporte(x, 0, Y_ENTRADA - R));
  [10.2, 14, 16.6].forEach(x => suporte(x, 0, Y - R));
  [1.6].forEach(x => suporte(x, 0, Y - R));

  // --------------------------------------------------------------- tanque
  const matAco = mat(0x9aa7b4, { metalness: 0.8, roughness: 0.3 });
  const tanque = new THREE.Group(); scene.add(tanque);
  const vidroMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd0ff, transparent: true, opacity: 0.17, roughness: 0.1, metalness: 0,
    side: THREE.DoubleSide, depthWrite: false, emissive: 0x000000 });
  const vidro = new THREE.Mesh(new THREE.CylinderGeometry(TQ.r, TQ.r, TQ.h, 56, 1, true), vidroMat);
  vidro.position.y = TQ.y0 + TQ.h / 2; vidro.renderOrder = 3; tanque.add(vidro);

  const aguaGeo = new THREE.CylinderGeometry(TQ.r - 0.06, TQ.r - 0.06, TQ.h, 56);
  aguaGeo.translate(0, TQ.h / 2, 0);
  const agua = new THREE.Mesh(aguaGeo, new THREE.MeshStandardMaterial({
    color: 0x2a74b8, transparent: true, opacity: 0.82, roughness: 0.2, metalness: 0.1, emissive: 0x0a2a4a, emissiveIntensity: 0.7 }));
  agua.position.y = TQ.y0; agua.renderOrder = 2; tanque.add(agua);

  const fundo = new THREE.Mesh(new THREE.CylinderGeometry(TQ.r + 0.04, 0.35, 0.4, 56), matAco);
  fundo.position.y = TQ.y0 - 0.2; tanque.add(sombra(fundo));
  const tampa = new THREE.Mesh(new THREE.CylinderGeometry(TQ.r + 0.05, TQ.r + 0.05, 0.12, 56), matAco);
  tampa.position.y = TQ.y0 + TQ.h + 0.06; tanque.add(sombra(tampa));
  const domo = new THREE.Mesh(new THREE.SphereGeometry(TQ.r * 0.98, 56, 14, 0, Math.PI * 2, 0, Math.PI / 2), matAco);
  domo.scale.y = 0.3; domo.position.y = TQ.y0 + TQ.h + 0.12; tanque.add(sombra(domo));
  const bocal = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 20), matAco);
  bocal.position.set(0.8, TQ.y0 + TQ.h + 0.45, 0.2); tanque.add(sombra(bocal));
  for (const f of [0.25, 0.85]) {          // marcas dos limites L (25%) e H (85%)
    const anel = new THREE.Mesh(new THREE.TorusGeometry(TQ.r + 0.03, 0.035, 8, 72),
      new THREE.MeshStandardMaterial({ color: 0xf5a623, emissive: 0xf5a623, emissiveIntensity: 0.6 }));
    anel.rotation.x = Math.PI / 2; anel.position.y = TQ.y0 + TQ.h * f; tanque.add(anel);
  }
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const pe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, TQ.y0 - 0.4, 12), matSup);
    pe.position.set(sx * 1.25, (TQ.y0 - 0.4) / 2, sz * 1.25); tanque.add(sombra(pe));
  }

  // indicador de nível (tubo de vidro) — LT-101
  const GX = TQ.r + 0.75;
  const tuboVidro = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, TQ.h, 16),
    new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.25, roughness: 0.1, depthWrite: false }));
  tuboVidro.position.set(GX, TQ.y0 + TQ.h / 2, 0); tuboVidro.renderOrder = 3; tanque.add(tuboVidro);
  const aguaTuboGeo = new THREE.CylinderGeometry(0.065, 0.065, TQ.h, 12); aguaTuboGeo.translate(0, TQ.h / 2, 0);
  const aguaTubo = new THREE.Mesh(aguaTuboGeo, new THREE.MeshStandardMaterial({ color: 0x3a9bff, emissive: 0x1a5fa8, emissiveIntensity: 0.8 }));
  aguaTubo.position.set(GX, TQ.y0, 0); tanque.add(aguaTubo);
  for (const y of [TQ.y0 + 0.1, TQ.y0 + TQ.h - 0.1])
    tanque.add(cilindroEntre([TQ.r, y, 0], [GX, y, 0], 0.05, matAco));
  for (let i = 0; i <= 5; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.025), mat(0xd8e1ea));
    t.position.set(GX + 0.2, TQ.y0 + TQ.h * i / 5, 0); tanque.add(t);
  }

  // sensor de temperatura — TT-101
  const sonda = cilindroEntre([TQ.r, 3.2, 0], [TQ.r + 0.7, 3.2, 0], 0.07, matAco); tanque.add(sonda);
  const cabecoteTT = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), mat(0x3d6b9a)); cabecoteTT.position.set(TQ.r + 0.85, 3.2, 0); tanque.add(sombra(cabecoteTT));

  // --------------------------------------------------------------- bombas
  const clicaveis = [];
  const bombas = [];
  for (const [tag, z] of Object.entries(PZ)) {
    const g = new THREE.Group(); g.userData.tag = tag; g.position.set(PX, 0, z);
    const mats = [];
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.2, 1.5), mat(0x2b3540, { metalness: 0.3 })); base.position.y = 0.1; g.add(sombra(base));
    const carcaca = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 28), mat(0x4a6f93)); carcaca.rotation.z = Math.PI / 2; carcaca.position.y = Y; g.add(sombra(carcaca)); mats.push(carcaca.material);
    const pescoco = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.38, 0.45, 20), matAco); pescoco.position.y = 1.65; g.add(sombra(pescoco));
    const matMotor = mat(0x5b6b7b, { metalness: 0.5, roughness: 0.45 });
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.3, 28), matMotor); motor.position.y = 2.5; g.add(sombra(motor)); mats.push(matMotor);
    for (let i = 0; i < 6; i++) {
      const aleta = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.05, 28), matMotor); aleta.position.y = 1.95 + i * 0.2; g.add(sombra(aleta));
    }
    const ventilador = new THREE.Group(); ventilador.position.y = 3.3;
    for (let i = 0; i < 6; i++) {
      const pa = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.12), mat(0xdfe6ee, { metalness: 0.2 }));
      pa.position.x = 0.26; const arm = new THREE.Group(); arm.rotation.y = i * Math.PI / 3; arm.add(pa); ventilador.add(arm);
    }
    const eixo = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 12), matAco); ventilador.add(eixo);
    g.add(ventilador);
    const gradeV = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.025, 8, 36), matAco); gradeV.rotation.x = Math.PI / 2; gradeV.position.y = 3.4; g.add(gradeV);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), new THREE.MeshStandardMaterial({ color: 0x39434d })); lamp.position.y = 3.85; g.add(lamp);
    g.add(hitBox(2.6, 4.2, 1.8, 2.1));
    const r = rotulo(tag, 'eq3d'); r.position.set(0, 4.5, 0); g.add(r);
    g.userData.mats = mats;
    scene.add(g); clicaveis.push(g);
    bombas.push({ tag, g, motor, mats, ventilador, lamp, rot: r, vel: 0 });
  }

  // --------------------------------------------------------------- válvulas
  const valvulas = [];
  for (const [tag, x, y] of [['XV-101', XV1_X, Y_ENTRADA], ['XV-102', XV2_X, Y]]) {
    const g = new THREE.Group(); g.userData.tag = tag; g.position.set(x, y, 0);
    const mCorpo = mat(0x56626f, { metalness: 0.5, roughness: 0.4 });
    const c1 = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.85, 24), mCorpo); c1.rotation.z = -Math.PI / 2; c1.position.x = -0.42;
    const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.52, 0.85, 24), mCorpo); c2.rotation.z = Math.PI / 2; c2.position.x = 0.42;
    g.add(sombra(c1), sombra(c2));
    const haste = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.0, 12), matAco); haste.position.y = 0.6; g.add(sombra(haste));
    const castelo = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), mat(0x3a4652)); castelo.position.y = 0.2; g.add(sombra(castelo));
    const volante = new THREE.Group(); volante.position.y = 1.15;
    const aro = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 10, 32), mat(0xc0392b, { metalness: 0.3 })); aro.rotation.x = Math.PI / 2; volante.add(sombra(aro));
    for (let i = 0; i < 3; i++) {
      const raio = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.04, 0.05), mat(0xc0392b, { metalness: 0.3 })); raio.rotation.y = i * Math.PI / 3; volante.add(raio);
    }
    g.add(volante);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 16), new THREE.MeshStandardMaterial({ color: 0x39434d })); lamp.position.y = 1.75; g.add(lamp);
    g.add(hitBox(1.9, 2.2, 1.2, 0.8));
    const r = rotulo(tag, 'eq3d'); r.position.set(0, 2.45, 0); g.add(r);
    g.userData.mats = [mCorpo];
    scene.add(g); clicaveis.push(g);
    valvulas.push({ tag, g, mCorpo, volante, lamp, rot: r, pos: 1 });
  }

  // --------------------------------------------------------------- instrumentos
  // PT-101 — manômetro com ponteiro
  const manometro = new THREE.Group(); manometro.position.set(10.2, 0, 0); scene.add(manometro);
  manometro.add(cilindroEntre([0, Y + R, 0], [0, 2.1, 0], 0.06, matAco));
  const aroM = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.16, 36), mat(0x2b3540)); aroM.rotation.x = Math.PI / 2; aroM.position.y = 2.6; manometro.add(sombra(aroM));
  const tex = texturaManometro();
  const faceM = new THREE.Mesh(new THREE.CircleGeometry(0.46, 40), new THREE.MeshBasicMaterial(tex ? { map: tex } : { color: 0xf2f4f6 }));
  faceM.position.set(0, 2.6, 0.085); manometro.add(faceM);
  const ponteiro = new THREE.Group(); ponteiro.position.set(0, 2.6, 0.1); manometro.add(ponteiro);
  const agulha = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.36, 0.01), new THREE.MeshBasicMaterial({ color: 0xd62828 })); agulha.position.y = 0.14; ponteiro.add(agulha);
  ponteiro.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 12), new THREE.MeshBasicMaterial({ color: 0x222222 })));
  ponteiro.children[1].rotation.x = Math.PI / 2;
  ponteiro.rotation.z = 2.356;

  // FT-101 — medidor de vazão
  const medidor = new THREE.Group(); medidor.position.set(15, Y, 0); scene.add(medidor);
  const corpoFT = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.0, 28), mat(0x3d6b9a)); corpoFT.rotation.z = Math.PI / 2; medidor.add(sombra(corpoFT));
  const caixaFT = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.5), mat(0xdfe6ee, { metalness: 0.2 })); caixaFT.position.y = 0.7; medidor.add(sombra(caixaFT));
  const telaFT = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ color: 0x0f3d2a })); telaFT.position.set(0, 0.7, 0.26); medidor.add(telaFT);

  // --------------------------------------------------------------- rótulos
  const rLT = rotulo('LT-101 · Nível', 'inst3d'); rLT.position.set(GX + 1.5, 5.2, 0); scene.add(rLT);
  const rTT = rotulo('TT-101 · Temp.', 'inst3d'); rTT.position.set(TQ.r + 1.9, 3.2, 0); scene.add(rTT);
  const rPT = rotulo('PT-101 · Pressão', 'inst3d'); rPT.position.set(10.2, 3.6, 0); scene.add(rPT);
  const rFT = rotulo('FT-101 · Vazão', 'inst3d'); rFT.position.set(15, 2.2, 0); scene.add(rFT);
  const rTQ = rotulo('TQ-01', 'tank3d'); rTQ.position.set(0, TQ.y0 + TQ.h + 1.4, 0); scene.add(rTQ);
  const rIn = rotulo('Entrada', 'dica3d'); rIn.position.set(X_ENTRADA, Y_ENTRADA + 0.8, 0); scene.add(rIn);
  const rOut = rotulo('Processo →', 'dica3d'); rOut.position.set(X_FIM, Y + 0.8, 0); scene.add(rOut);
  rIn.userData.v.textContent = ''; rOut.userData.v.textContent = '';
  const rotSens = { 'LT-101': rLT, 'TT-101': rTT, 'PT-101': rPT, 'FT-101': rFT };

  // --------------------------------------------------------------- fluxos
  const F = {
    entrada: new Fluxo([X_ENTRADA, Y_ENTRADA, 0], [-TQ.r + 0.1, Y_ENTRADA, 0]),
    saida1:  new Fluxo([0, TQ.y0 - 0.3, 0], [0, Y, 0]),
    saida2:  new Fluxo([0, Y, 0], [MX, Y, 0]),
    principal: new Fluxo([HX, Y, 0], [X_FIM, Y, 0]),
  };
  for (const [tag, z] of Object.entries(PZ)) {
    F['man' + tag]  = new Fluxo([MX, Y, 0], [MX, Y, z]);
    F['suc' + tag]  = new Fluxo([MX, Y, z], [PX - 0.6, Y, z]);
    F['des' + tag]  = new Fluxo([PX + 0.6, Y, z], [HX, Y, z]);
    F['hdr' + tag]  = new Fluxo([HX, Y, z], [HX, Y, 0]);
  }
  Object.values(F).forEach(f => scene.add(f.mesh));

  // --------------------------------------------------------------- atualização por quadro
  let nivel = 60, pressao = 0;
  const fmt = (v, u) => (v == null ? '--' : `${v.toFixed(u === 'm3/h' ? 0 : 1)} ${u}`);

  function atualizar(estado, t, dt) {
    if (!estado) return;
    const eq = {}; estado.equipamentos.forEach(e => { eq[e.tag] = e.estado; });
    const sn = {}; estado.sensores.forEach(s => { sn[s.tag] = s; });
    const k = Math.min(1, dt * 4);

    // nível
    const alvo = Math.max(0, Math.min(100, sn['LT-101']?.valor_atual ?? nivel));
    nivel += (alvo - nivel) * k;
    const esc = Math.max(0.002, nivel / 100);
    agua.scale.y = esc; aguaTubo.scale.y = esc;

    // bombas
    for (const b of bombas) {
      const st = eq[b.tag] ?? 'DESLIGADA';
      b.vel += ((st === 'LIGADA' ? 18 : 0) - b.vel) * Math.min(1, dt * 2.5);
      b.ventilador.rotation.y += b.vel * dt;
      b.motor.material.color.setHex(COR_BOMBA[st] ?? 0x5b6b7b);
      lampada(b.lamp, st, t);
      b.rot.userData.t.textContent = b.tag; b.rot.userData.v.textContent = st;
      b.rot.userData.el.className = 'lbl3d eq3d s-' + st;
    }
    // válvulas
    for (const v of valvulas) {
      const st = eq[v.tag] ?? 'ABERTA';
      v.pos += ((st === 'ABERTA' ? 1 : 0) - v.pos) * Math.min(1, dt * 3);
      v.volante.rotation.y = (1 - v.pos) * Math.PI * 3;
      v.mCorpo.color.setHex(COR_VALV[st] ?? 0x56626f);
      lampada(v.lamp, st, t);
      v.rot.userData.t.textContent = v.tag; v.rot.userData.v.textContent = st;
      v.rot.userData.el.className = 'lbl3d eq3d s-' + st;
    }

    // instrumentos (rótulos)
    for (const [tag, r] of Object.entries(rotSens)) {
      const s = sn[tag]; if (!s) continue;
      r.userData.v.textContent = fmt(s.valor_atual, s.unidade);
      r.userData.el.className = 'lbl3d inst3d ' + (s.estado_alarme === 'NORMAL' ? '' : s.estado_alarme);
    }
    rTQ.userData.t.textContent = 'TQ-01'; rTQ.userData.v.textContent = `${nivel.toFixed(1)} %`;
    rTQ.userData.el.className = 'lbl3d tank3d ' + (sn['LT-101'] && sn['LT-101'].estado_alarme !== 'NORMAL' ? sn['LT-101'].estado_alarme : '');

    // manômetro
    pressao += ((sn['PT-101']?.valor_atual ?? 0) - pressao) * k;
    ponteiro.rotation.z = 2.356 - (Math.max(0, Math.min(10, pressao)) / 10) * 4.712;

    // brilho de alarme no tanque
    const al = sn['LT-101']?.estado_alarme ?? 'NORMAL';
    if (al === 'HH' || al === 'LL') { vidroMat.emissive.setHex(0xff2020); vidroMat.emissiveIntensity = 0.25 + 0.2 * Math.sin(t * 6); }
    else if (al === 'H' || al === 'L') { vidroMat.emissive.setHex(0xf5a623); vidroMat.emissiveIntensity = 0.18; }
    else { vidroMat.emissive.setHex(0x000000); vidroMat.emissiveIntensity = 0; }

    // fluxos
    const on = (tag) => eq[tag] === 'LIGADA';
    const p1 = on('P-101'), p2 = on('P-102'), qualquer = p1 || p2;
    const saidaAberta = eq['XV-102'] === 'ABERTA';
    F.entrada.atualizar(t, eq['XV-101'] === 'ABERTA' && nivel < 99.5);
    F.saida1.atualizar(t, qualquer); F.saida2.atualizar(t, qualquer);
    for (const [tag, ligada] of [['P-101', p1], ['P-102', p2]]) {
      F['man' + tag].atualizar(t, ligada); F['suc' + tag].atualizar(t, ligada);
      F['des' + tag].atualizar(t, ligada && saidaAberta); F['hdr' + tag].atualizar(t, ligada && saidaAberta);
    }
    F.principal.atualizar(t, qualquer && saidaAberta);
  }

  return { scene, clicaveis, atualizar, bombas, valvulas, agua, rotulos: { rLT, rTT, rPT, rFT, rTQ } };
}

// ----------------------------------------------------------------------
//  Renderização interativa
// ----------------------------------------------------------------------
export function iniciar(container) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
    if (!renderer.getContext()) throw new Error('sem contexto WebGL');
  } catch (e) {
    console.warn('WebGL indisponível:', e);
    return null;
  }
  const cena = criarCena();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
  container.prepend(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  Object.assign(labelRenderer.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
  container.appendChild(labelRenderer.domElement);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
  camera.position.set(...VISTAS.geral.pos);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...VISTAS.geral.alvo);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 5, maxDistance: 55, maxPolarAngle: Math.PI / 2 - 0.03, autoRotateSpeed: 0.8 });
  controls.update();

  const tip = container.querySelector('#tip3d');
  const raycaster = new THREE.Raycaster(); const mouse = new THREE.Vector2();
  let hover = null, voo = null;

  function tagSob(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(mouse, camera);
    const hit = raycaster.intersectObjects(cena.clicaveis, true)[0];
    if (!hit) return null;
    let o = hit.object; while (o && !o.userData.tag) o = o.parent;
    return o || null;
  }
  function destacar(g) {
    if (hover === g) return;
    if (hover) hover.userData.mats?.forEach(m => m.emissive.setHex(0x000000));
    hover = g;
    if (g) g.userData.mats?.forEach(m => { m.emissive.setHex(0x1c3b5c); });
    renderer.domElement.style.cursor = g ? 'pointer' : 'grab';
  }
  renderer.domElement.addEventListener('pointermove', (ev) => {
    const g = tagSob(ev); destacar(g);
    if (tip) {
      if (g) {
        const e = window.__estado?.equipamentos.find(x => x.tag === g.userData.tag);
        tip.textContent = `${g.userData.tag} · ${e ? e.estado : ''} — clique para operar`;
        const r = container.getBoundingClientRect();
        tip.style.left = (ev.clientX - r.left + 14) + 'px'; tip.style.top = (ev.clientY - r.top + 14) + 'px'; tip.style.display = 'block';
      } else tip.style.display = 'none';
    }
  });
  renderer.domElement.addEventListener('pointerleave', () => { destacar(null); if (tip) tip.style.display = 'none'; });
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY, t: performance.now() }; });
  renderer.domElement.addEventListener('pointerup', (ev) => {
    if (!down) return;
    const curto = Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 5 && performance.now() - down.t < 500;
    down = null;
    if (!curto || ev.button !== 0) return;
    const g = tagSob(ev);
    if (g && window.abrirDialogo) window.abrirDialogo(g.userData.tag);
  });

  // vistas predefinidas
  const ease = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  function irPara(nome) {
    const v = VISTAS[nome]; if (!v) return;
    voo = { t: 0, p0: camera.position.clone(), a0: controls.target.clone(), p1: new THREE.Vector3(...v.pos), a1: new THREE.Vector3(...v.alvo) };
    controls.autoRotate = false;
    const ar = container.querySelector('#auto3d'); if (ar) ar.checked = false;
  }
  controls.addEventListener('start', () => { voo = null; });
  container.querySelectorAll('[data-vista]').forEach(b => { b.onclick = () => irPara(b.dataset.vista); });
  const ar = container.querySelector('#auto3d'); if (ar) ar.onchange = () => { controls.autoRotate = ar.checked; };
  const fs = container.querySelector('#fs3d');
  if (fs) fs.onclick = () => { document.fullscreenElement ? document.exitFullscreen() : container.requestFullscreen?.(); };

  function redimensionar() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); labelRenderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(redimensionar).observe(container);
  redimensionar();

  let ultimo = performance.now();
  function quadro(agora) {
    requestAnimationFrame(quadro);
    const dt = Math.min(0.1, (agora - ultimo) / 1000); ultimo = agora;
    if (container.getClientRects().length === 0) return;      // oculto (aba/2D): não renderiza
    if (voo) {
      voo.t += dt / 1.2; const k = ease(Math.min(1, voo.t));
      camera.position.lerpVectors(voo.p0, voo.p1, k); controls.target.lerpVectors(voo.a0, voo.a1, k);
      if (voo.t >= 1) voo = null;
    }
    controls.update();
    cena.atualizar(window.__estado, agora / 1000, dt);
    renderer.render(cena.scene, camera);
    labelRenderer.render(cena.scene, camera);
  }
  requestAnimationFrame(quadro);
  return { cena, camera, controls, irPara };
}

// Inicialização automática na página
if (typeof document !== 'undefined' && document.getElementById('cena3d')) {
  const api = iniciar(document.getElementById('cena3d'));
  window.Planta3D = api;
  if (!api && window.__mostrar2D) window.__mostrar2D('WebGL indisponível neste navegador — exibindo a visão 2D.');
}
