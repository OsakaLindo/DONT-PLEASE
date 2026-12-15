let platform = 'phone';
let race = 'human';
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
let keys = {};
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

function selectPlatform(p) {
  platform = p;
  document.getElementById('platform-screen').classList.add('hidden');
  document.getElementById('race-screen').classList.remove('hidden');
}

function selectRace(r) {
  race = r;
  document.getElementById('race-screen').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  if (platform === 'phone') {
    document.getElementById('mobile-controls').classList.remove('hidden');
  } else {
    document.getElementById('hug-btn').textContent = 'hug [H]';
    document.getElementById('creative-btn').textContent = 'Items [E]';
  }
  initGame();
}

// Web Audio Synthesizer for Purr & Bed Springs
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playPurr() {
  if (audioCtx.state === 'suspended') audioCtx.resume();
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
  if (audioCtx.state === 'suspended') audioCtx.resume();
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
  setupInputs();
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
  // Brick House with Door, Window, Torch, Bed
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
  const skinColor = race === 'neko' ? 0xfaf7f7 : 0xe0ac69;
  const shirtColor = race === 'neko' ? 0xfaf7f7 : 0x00acc1;

  // First-person arms
  fpRig = new THREE.Group();
  leftArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: skinColor }));
  leftArmFP.position.set(-0.38, -0.32, -0.45);
  rightArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: skinColor }));
  rightArmFP.position.set(0.38, -0.32, -0.45);

  // Longer third center-lower arm slightly further back
  thirdArmFP = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.05), new THREE.MeshLambertMaterial({ color: skinColor }));
  thirdArmFP.position.set(0, -0.44, -0.52);

  fpRig.add(leftArmFP, rightArmFP, thirdArmFP);
  camera.add(fpRig);
  scene.add(camera);

  // Third-person character
  tpRig = createHumanoidMesh(race === 'neko');
  leftArmTP = tpRig.userData.leftArm;
  rightArmTP = tpRig.userData.rightArm;
  thirdArmTP = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.05), new THREE.MeshLambertMaterial({ color: skinColor }));
  thirdArmTP.position.set(0, 0.92, -0.45);
  tpRig.add(thirdArmTP);
  tpRig.visible = false;
  scene.add(tpRig);
}

function createHumanoidMesh(isNeko) {
  const g = new THREE.Group();
  const bodyCol = isNeko ? 0xfaf7f7 : 0x00acc1;
  const headCol = isNeko ? 0xfaf7f7 : 0xe0ac69;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.75, 0.28), new THREE.MeshLambertMaterial({ color: bodyCol }));
  torso.position.y = 1.12;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 0.48), new THREE.MeshLambertMaterial({ color: headCol }));
  head.position.y = 1.74;

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), new THREE.MeshLambertMaterial({ color: headCol }));
  leftArm.position.set(-0.36, 1.12, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), new THREE.MeshLambertMaterial({ color: headCol }));
  rightArm.position.set(0.36, 1.12, 0);

  g.add(torso, head, leftArm, rightArm);

  if (isNeko) {
    // Red collar, cat ears, blue eyes, pink blush, black nose
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.32), new THREE.MeshLambertMaterial({ color: 0xe57373 }));
    collar.position.y = 1.48;
    const earL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), new THREE.MeshLambertMaterial({ color: 0xfaf7f7 }));
    earL.position.set(-0.14, 2.04, 0);
    const earR = earL.clone();
    earR.position.x = 0.14;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.05), new THREE.MeshLambertMaterial({ color: 0x111111 }));
    nose.position.set(0, 1.66, -0.25);
    g.add(collar, earL, earR, nose);
  }

  g.userData = { leftArm, rightArm };
  return g;
}

function spawnEntities() {
  const types = [
    { kind: 'cow', color: 0x5d4037, w: 0.7, h: 0.8, l: 1.1 },
    { kind: 'pig', color: 0xf48fb1, w: 0.6, h: 0.6, l: 0.9 },
    { kind: 'sheep', color: 0xeeeeee, w: 0.65, h: 0.75, l: 1.0 },
    { kind: 'chicken', color: 0xffffff, w: 0.35, h: 0.45, l: 0.45 },
    { kind: 'rabbit', color: 0xd7ccc8, w: 0.3, h: 0.35, l: 0.4 },
    { kind: 'horse', color: 0x8d6e63, w: 0.75, h: 1.1, l: 1.3 }
  ];

  types.forEach((t, i) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, t.l), new THREE.MeshLambertMaterial({ color: t.color }));
    mesh.position.set(-6 + i * 2.5, 0.5 + t.h / 2, 3);
    mesh.userData = { isAnimal: true, kind: t.kind, dir: Math.random() * Math.PI * 2, timer: 0 };
    scene.add(mesh);
    entities.push(mesh);
  });

  // Humanoid White Cat NPCs
  for (let i = 0; i < 3; i++) {
    const npc = createHumanoidMesh(true);
    npc.position.set(3 + i * 2, 0.5, -1 + i * 2);
    npc.userData = { isNpc: true, name: `Neko_${i + 1}`, dir: Math.random() * 6.28, timer: 0 };
    scene.add(npc);
    entities.push(npc);
  }
}

function spawnParticle(pos, color) {
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color }));
  
