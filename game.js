let isThirdPerson = false;
let isPetting = false;
let isHugging = false;
let isDancing = false;
let isSleeping = false;
let crouch = false;
let lastPettedNpc = null;
let targetedEntity = null;
let yaw = 0, pitch = 0;
let playerPos = new THREE.Vector3(0, 3, 6);
let velY = 0, onGround = false;
let moveInput = { x: 0, z: 0 };
let dayTime = 0.25;
let petPhase = 0;

const HOTBAR_SIZE = 7;
let hotbar = new Array(HOTBAR_SIZE).fill(null);
let selectedSlot = 0;

const BLOCK_TYPES = {
  grass: { name: 'Grass', color: 0x4caf50 },
  dirt: { name: 'Dirt', color: 0x795548 },
  stone: { name: 'Stone', color: 0x9e9e9e },
  wood: { name: 'Wood', color: 0x6d4c41 },
  brick: { name: 'Brick', color: 0xb71c1c },
  glass: { name: 'Glass', color: 0xb3e5fc, transparent: true },
  door: { name: 'Door', color: 0x5d4037, interactive: 'door' },
  torch: { name: 'Torch', color: 0xffeb3b, light: true },
  bed: { name: 'Bed', color: 0xe53935, interactive: 'bed' }
};

let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

function playPurr() {
  ensureAudio();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(28, audioCtx.currentTime);
  gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.35);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.35);
}

function playSpring() {
  ensureAudio();
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(160, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(420, audioCtx.currentTime + 0.12);
  osc.frequency.exponentialRampToValueAtTime(190, audioCtx.currentTime + 0.25);
  gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.26);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + 0.26);
}

let scene, camera, renderer, sunLight, ambientLight;
let blocks = new Map();
let blockMeshes = [];
let entities = [];
let particles = [];
let fpRig, thirdArmFP, leftArmFP, rightArmFP;
let tpRig, thirdArmTP, leftArmTP, rightArmTP;

window.addEventListener('DOMContentLoaded', () => {
  initGame();
});

function initGame() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb);
  scene.fog = new THREE.Fog(0x87ceeb, 20, 65);

  camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 100);
  renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
  scene.add(ambientLight);
  sunLight = new THREE.DirectionalLight(0xffffff, 0.8);
  sunLight.position.set(20, 40, 20);
  scene.add(sunLight);

  buildWorld();
  buildPlayerRigs();
  spawnEntities();
  setupUI();
  setupTouchControls();
  animate();
}

function blockKey(x, y, z) {
  return `${Math.round(x)},${Math.round(y)},${Math.round(z)}`;
}

function addBlock(x, y, z, type) {
  const key = blockKey(x, y, z);
  if (blocks.has(key)) removeBlock(x, y, z);
  const def = BLOCK_TYPES[type];
  let geo = new THREE.BoxGeometry(1, type === 'bed' ? 0.5 : 1, type === 'bed' ? 1.8 : 1);
  if (type === 'torch') geo = new THREE.BoxGeometry(0.18, 0.65, 0.18);
  const mat = new THREE.MeshLambertMaterial({
    color: def.color,
    transparent: !!def.transparent,
    opacity: def.transparent ? 0.55 : 1
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, type === 'bed' ? y - 0.25 : y, z);
  mesh.userData = { x, y, z, type, open: false };
  if (def.light) {
    const pt = new THREE.PointLight(0xffaa33, 1.3, 9);
    pt.position.set(0, 0.3, 0);
    mesh.add(pt);
  }
  scene.add(mesh);
  blocks.set(key, mesh);
  blockMeshes.push(mesh);
}

function removeBlock(x, y, z) {
  const key = blockKey(x, y, z);
  const mesh = blocks.get(key);
  if (!mesh) return;
  scene.remove(mesh);
  blocks.delete(key);
  blockMeshes = blockMeshes.filter(m => m !== mesh);
}

function buildWorld() {
  for (let x = -18; x <= 18; x++) {
    for (let z = -18; z <= 18; z++) {
      addBlock(x, 0, z, 'grass');
      addBlock(x, -1, z, 'dirt');
    }
  }
  for (let x = -4; x <= 2; x++) {
    for (let z = -8; z <= -2; z++) {
      for (let y = 1; y <= 3; y++) {
        const edge = x === -4 || x === 2 || z === -8 || z === -2;
        if (edge) {
          if (x === -1 && z === -2 && y <= 2) {
            if (y === 1) addBlock(x, y, z, 'door');
          } else if (y === 2 && (x === -1 || z === -5)) {
            addBlock(x, y, z, 'glass');
          } else {
            addBlock(x, y, z, 'brick');
          }
        }
      }
      addBlock(x, 4, z, 'wood');
    }
  }
  addBlock(-3, 1, -6, 'bed');
  addBlock(1, 2, -7, 'torch');
}

function buildPlayerRigs() {
  const blackFur = 0x18181c;

  fpRig = new THREE.Group();
  leftArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: blackFur }));
  leftArmFP.position.set(-0.38, -0.32, -0.45);
  rightArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: blackFur }));
  rightArmFP.position.set(0.38, -0.32, -0.45);

  thirdArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.05), new THREE.MeshLambertMaterial({ color: blackFur }));
  thirdArmFP.position.set(0, -0.44, -0.52);

  fpRig.add(leftArmFP, rightArmFP, thirdArmFP);
  camera.add(fpRig);
  scene.add(camera);

  tpRig = createNekoMesh({ furColor: blackFur, eyeColor: 0xff1744, hasTail: true, hasThirdArm: true });
  leftArmTP = tpRig.userData.leftArm;
  rightArmTP = tpRig.userData.rightArm;
  thirdArmTP = tpRig.userData.thirdArm;
  tpRig.visible = false;
  scene.add(tpRig);
}

function createNekoMesh({ furColor = 0xfaf7f7, eyeColor = 0x42a5f5, hasTail = true, hasThirdArm = true } = {}) {
  const g = new THREE.Group();
  const furMat = new THREE.MeshLambertMaterial({ color: furColor });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.78, 0.3), furMat);
  torso.position.y = 1.14;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), furMat);
  head.position.y = 1.77;

  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), furMat);
  legL.position.set(-0.14, 0.38, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), furMat);
  legR.position.set(0.14, 0.38, 0);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), furMat);
  leftArm.position.set(-0.4, 1.14, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), furMat);
  rightArm.position.set(0.4, 1.14, 0);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.34), new THREE.MeshLambertMaterial({ color: 0x1e88e5 }));
  collar.position.y = 1.51;

  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), furMat);
  earL.position.set(-0.14, 2.07, 0);
  const earR = earL.clone();
  earR.position.x = 0.14;

  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), eyeMat);
  eyeL.position.set(-0.11, 1.78, -0.24);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.04), new THREE.MeshLambertMaterial({ color: 0x222222 }));
  nose.position.set(0, 1.69, -0.245);

  g.add(torso, head, legL, legR, leftArm, rightArm, collar, earL, earR, eyeL, eyeR, nose);

  let thirdArm = null;
  if (hasThirdArm) {
    thirdArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.05), furMat);
    thirdArm.position.set(0, 0.92, -0.45);
    g.add(thirdArm);
  }

  let tail = null;
  if (hasTail) {
    tail = new THREE.Group();
    tail.position.set(0, 0.84, 0.15);
    const tailBase = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.45), furMat);
    tailBase.position.set(0, 0.08, 0.2);
    tailBase.rotation.x = 0.45;
    const tailTip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.32), furMat);
    tailTip.position.set(0, 0.24, 0.46);
    tailTip.rotation.x = 0.9;
    tail.add(tailBase, tailTip);
    g.add(tail);
  }

  g.userData = { leftArm, rightArm, thirdArm, tail };
  return g;
}

function spawnEntities() {
  const maleNames = ['Leo', 'Kai', 'Sora'];
  for (let i = 0; i < 3; i++) {
    const npc = createNekoMesh({ furColor: 0xfaf7f7, eyeColor: 0x42a5f5, hasTail: true, hasThirdArm: true });
    npc.position.set(3 + i * 2, 0.5, -1 + i * 2);
    npc.userData = { ...npc.userData, isNpc: true, gender: 'male', name: maleNames[i], dir: Math.random() * 6.28, timer: 0 };
    scene.add(npc);
    entities.push(npc);
  }
}

function spawnParticle(pos, color, vy = 0.9) {
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), new THREE.MeshBasicMaterial({ color }));
  p.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.55, 0.6, (Math.random() - 0.5) * 0.55));
  p.userData = { life: 0.95, vy };
  scene.add(p);
  particles.push(p);
}

function setupUI() {
  renderHotbar();
  const grid = document.getElementById('creative-grid');
  Object.keys(BLOCK_TYPES).forEach(key => {
    const btn = document.createElement('button');
    btn.className = 'mc-btn mini';
    btn.textContent = BLOCK_TYPES[key].name;
    btn.onclick = () => {
      hotbar[selectedSlot] = key;
      renderHotbar();
    };
    grid.appendChild(btn);
  });

  document.getElementById('creative-btn').onclick = toggleCreative;
