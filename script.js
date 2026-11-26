/* =========================================================
   Car Crash 3D — pulemyot + kattaroq o'lcham
   ========================================================= */

// ====== DOM ======
const canvasContainer = document.getElementById('gameCanvas');
const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('highScore');
const speedEl = document.getElementById('speed');
const ammoEl = document.getElementById('ammo');
const startScreen = document.getElementById('startScreen');
const gameOverScreen = document.getElementById('gameOverScreen');
const startBtn = document.getElementById('startBtn');
const restartBtn = document.getElementById('restartBtn');
const resetRecordBtn = document.getElementById('resetRecordBtn');
const muteBtn = document.getElementById('muteBtn');
const finalScoreEl = document.getElementById('finalScore');
const finalHighScoreEl = document.getElementById('finalHighScore');
const newRecordEl = document.getElementById('newRecord');

// ====== Konfiguratsiya ======
const LANE_COUNT = 4;
const LANE_WIDTH = 3.2;
const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH;
const STORAGE_KEY = 'carCrashHighScore3D';

const BASE_FORWARD_SPEED = 30;
const SPEED_INCREASE_PER_100 = 9;
const MAX_SPEED = 95;
const LATERAL_SPEED = 20;

const LONGITUDINAL_SPEED = 12;
const MIN_PLAYER_Z = 2;
const MAX_PLAYER_Z = 13;

// Pulemyot
const BULLET_SPEED = 55;         // o'q tezligi (birlik/sek)
const FIRE_COOLDOWN = 0.18;      // o'qlar orasidagi vaqt (sek) — o'rtacha tezlik
const BULLET_DAMAGE = 34;        // har o'q 34 HP (3 o'q = 100 HP)
const OBSTACLE_HP = 100;

// ====== Holat ======
let gameState = 'menu';
let score = 0;
let highScore = loadHighScore();
let speed = 1;
let forwardSpeed = BASE_FORWARD_SPEED;
let animationId = null;
let clock = null;
let lastSpawnTime = 0;
let elapsedTime = 0;
let isMuted = false;
let lastFireTime = 0;
let isFiring = false;

const keys = { left: false, right: false, up: false, down: false, fire: false };

// ====== Three.js ======
let scene, camera, renderer;
let playerCar;
const roadSegments = [];
const sideObjects = [];
const obstacles = [];
const bullets = [];

// ====== Audio ======
const AudioCtx = window.AudioContext || window.webkitAudioContext;
let audioCtx = null;

let engineGain = null;
let engineOsc1 = null, engineOsc2 = null, engineFilter = null, engineNoise = null, engineNoiseGain = null;
let audioStarted = false;

// Generativ musiqa
let musicGain = null;
let musicPlaying = false;
let musicSchedulerId = null;
let musicNextTime = 0;
let musicStep = 0;

const MUSIC_BPM = 128;
const MUSIC_STEP_DUR = 60 / MUSIC_BPM / 4;
const MUSIC_BASS = [55.00, 65.41, 73.42, 82.41];
const MUSIC_CHORDS = [
    [220.00, 261.63, 329.63],
    [174.61, 220.00, 261.63],
    [196.00, 246.94, 293.66],
    [164.81, 196.00, 246.94]
];

function initAudio() {
    if (audioCtx) {
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return;
    }
    try { audioCtx = new AudioCtx(); } catch (e) { console.warn('Audio:', e); }
}

function unlockAudio() {
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
}

// =========================================================
// DVIGATEL OVOZI
// =========================================================
function startEngineSound() {
    if (!audioCtx) initAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    if (audioStarted) {
        if (engineGain && !isMuted) {
            engineGain.gain.setTargetAtTime(0.13, audioCtx.currentTime, 0.2);
        }
        return;
    }

    try {
        engineGain = audioCtx.createGain();
        engineGain.gain.value = 0.0;
        engineGain.connect(audioCtx.destination);

        engineFilter = audioCtx.createBiquadFilter();
        engineFilter.type = 'lowpass';
        engineFilter.frequency.value = 520;
        engineFilter.Q.value = 4;
        engineFilter.connect(engineGain);

        engineOsc1 = audioCtx.createOscillator();
        engineOsc1.type = 'sine';
        engineOsc1.frequency.value = 60;
        const g1 = audioCtx.createGain();
        g1.gain.value = 0.7;
        engineOsc1.connect(g1);
        g1.connect(engineFilter);
        engineOsc1.start();

        engineOsc2 = audioCtx.createOscillator();
        engineOsc2.type = 'triangle';
        engineOsc2.frequency.value = 90;
        const g2 = audioCtx.createGain();
        g2.gain.value = 0.45;
        engineOsc2.connect(g2);
        g2.connect(engineFilter);
        engineOsc2.start();

        const noiseBuf = audioCtx.createBuffer(1, audioCtx.sampleRate, audioCtx.sampleRate);
        const nd = noiseBuf.getChannelData(0);
        for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * 0.25;
        engineNoise = audioCtx.createBufferSource();
        engineNoise.buffer = noiseBuf;
        engineNoise.loop = true;

        engineNoiseGain = audioCtx.createGain();
        engineNoiseGain.gain.value = 0.05;

        const noiseFilter = audioCtx.createBiquadFilter();
        noiseFilter.type = 'bandpass';
        noiseFilter.frequency.value = 170;
        noiseFilter.Q.value = 1.2;

        engineNoise.connect(noiseFilter);
        noiseFilter.connect(engineNoiseGain);
        engineNoiseGain.connect(engineGain);
        engineNoise.start();

        engineGain.gain.setTargetAtTime(0.13, audioCtx.currentTime, 0.5);
        audioStarted = true;
    } catch (e) { console.warn('Engine:', e); }
}

function updateEngineSound() {
    if (!audioCtx || !engineOsc1) return;
    if (isMuted) return;
    try {
        const t = audioCtx.currentTime;
        const ratio = Math.min(1, forwardSpeed / MAX_SPEED);
        const baseF = 55 + ratio * 80;
        engineOsc1.frequency.setTargetAtTime(baseF, t, 0.15);
        if (engineOsc2) engineOsc2.frequency.setTargetAtTime(baseF * 1.5, t, 0.15);
        if (engineFilter) engineFilter.frequency.setTargetAtTime(460 + ratio * 380, t, 0.15);
        if (engineGain) engineGain.gain.setTargetAtTime(0.11 + ratio * 0.05, t, 0.15);
        if (engineNoiseGain) engineNoiseGain.gain.setTargetAtTime(0.04 + ratio * 0.04, t, 0.15);
    } catch (e) {}
}

function stopEngineSound() {
    if (!audioCtx) return;
    try {
        if (engineGain) engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.15);
        setTimeout(() => {
            try {
                if (engineOsc1) { engineOsc1.stop(); engineOsc1.disconnect(); engineOsc1 = null; }
                if (engineOsc2) { engineOsc2.stop(); engineOsc2.disconnect(); engineOsc2 = null; }
                if (engineNoise) { engineNoise.stop(); engineNoise.disconnect(); engineNoise = null; }
                if (engineFilter) { engineFilter.disconnect(); engineFilter = null; }
                if (engineNoiseGain) { engineNoiseGain.disconnect(); engineNoiseGain = null; }
                if (engineGain) { engineGain.disconnect(); engineGain = null; }
            } catch (e) {}
        }, 300);
    } catch (e) {}
    audioStarted = false;
}

// =========================================================
// PULEMYOT OVOZI
// =========================================================
function playGunSound() {
    if (!audioCtx || isMuted) return;
    try {
        const t = audioCtx.currentTime;
        // Qisqa "t-t" o'q ovozi
        const bs = audioCtx.sampleRate * 0.08;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bs, 4);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;

        const filt = audioCtx.createBiquadFilter();
        filt.type = 'highpass';
        filt.frequency.value = 800;

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

        src.connect(filt);
        filt.connect(gain);
        gain.connect(audioCtx.destination);
        src.start(t);
        src.stop(t + 0.08);

        // Past "puf" qo'shish
        const osc = audioCtx.createOscillator();
        const og = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(60, t + 0.06);
        og.gain.setValueAtTime(0.12, t);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        osc.connect(og);
        og.connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 0.08);
    } catch (e) {}
}

function playExplosionSound() {
    if (!audioCtx || isMuted) return;
    try {
        const t = audioCtx.currentTime;
        const dur = 0.5;
        const bs = audioCtx.sampleRate * dur;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bs, 2);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;

        const filt = audioCtx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(2000, t);
        filt.frequency.exponentialRampToValueAtTime(100, t + dur);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.4, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        src.connect(filt);
        filt.connect(gain);
        gain.connect(audioCtx.destination);
        src.start(t);
        src.stop(t + dur);
    } catch (e) {}
}

// =========================================================
// WHOOSH OVOZI
// =========================================================
function playWhooshSound(intensity) {
    if (!audioCtx || isMuted) return;
    try {
        const t = audioCtx.currentTime;
        const dur = 0.45;
        const bs = audioCtx.sampleRate * dur;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) {
            const env = Math.pow(Math.sin(Math.PI * (i / bs)), 1.5);
            d[i] = (Math.random() * 2 - 1) * env;
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;

        const filt = audioCtx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(1400, t);
        filt.frequency.exponentialRampToValueAtTime(500, t + dur);
        filt.Q.value = 0.9;

        const hp = audioCtx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 400;

        const gain = audioCtx.createGain();
        const vol = 0.25 * (intensity || 1);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(vol, t + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

        src.connect(filt);
        filt.connect(hp);
        hp.connect(gain);
        gain.connect(audioCtx.destination);
        src.start(t);
        src.stop(t + dur);
    } catch (e) {}
}

// =========================================================
// CRASH OVOZI
// =========================================================
function playCrashSound() {
    if (!audioCtx || isMuted) return;
    try {
        const duration = 0.7;
        const bs = audioCtx.sampleRate * duration;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bs, 2.2);
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;

        const filt = audioCtx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(2500, audioCtx.currentTime);
        filt.frequency.exponentialRampToValueAtTime(60, audioCtx.currentTime + duration);

        const gain = audioCtx.createGain();
        gain.gain.setValueAtTime(0.6, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(40, audioCtx.currentTime + 0.4);
        const oscGain = audioCtx.createGain();
        oscGain.gain.setValueAtTime(0.5, audioCtx.currentTime);
        oscGain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);
        osc.connect(oscGain);
        oscGain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.5);

        src.connect(filt);
        filt.connect(gain);
        gain.connect(audioCtx.destination);
        src.start();
        src.stop(audioCtx.currentTime + duration);
    } catch (e) {}
}

function playRecordSound() {
    if (!audioCtx || isMuted) return;
    try {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((f, i) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'triangle';
            osc.frequency.value = f;
            const t = audioCtx.currentTime + i * 0.13;
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(t);
            osc.stop(t + 0.32);
        });
    } catch (e) {}
}

// =========================================================
// GENERATIV MUSIQA
// =========================================================
function playKick(time) {
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(45, time + 0.14);
        gain.gain.setValueAtTime(0.0, time);
        gain.gain.linearRampToValueAtTime(0.5, time + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
        osc.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + 0.25);
    } catch (e) {}
}

function playHat(time, open) {
    try {
        const dur = open ? 0.12 : 0.04;
        const bs = audioCtx.sampleRate * dur;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bs, 2);
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const filt = audioCtx.createBiquadFilter();
        filt.type = 'highpass';
        filt.frequency.value = 8000;
        const gain = audioCtx.createGain();
        gain.gain.value = open ? 0.04 : 0.06;
        src.connect(filt);
        filt.connect(gain);
        gain.connect(musicGain);
        src.start(time);
        src.stop(time + dur);
    } catch (e) {}
}

function playSnare(time) {
    try {
        const dur = 0.15;
        const bs = audioCtx.sampleRate * dur;
        const buf = audioCtx.createBuffer(1, bs, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bs; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bs, 1.5);
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf;
        const filt = audioCtx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 2000;
        filt.Q.value = 0.7;
        const gain = audioCtx.createGain();
        gain.gain.value = 0.15;
        src.connect(filt);
        filt.connect(gain);
        gain.connect(musicGain);
        src.start(time);
        src.stop(time + dur);
    } catch (e) {}
}

function playBassNote(time, freq) {
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filt = audioCtx.createBiquadFilter();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(400, time);
        filt.frequency.exponentialRampToValueAtTime(120, time + 0.2);
        filt.Q.value = 3;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.14, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.22);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + 0.24);
    } catch (e) {}
}

function playLeadNote(time, freq, dur) {
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        const filt = audioCtx.createBiquadFilter();
        osc.type = 'square';
        osc.frequency.value = freq;
        filt.type = 'lowpass';
        filt.frequency.value = 2200;
        filt.Q.value = 1.5;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.035, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
        osc.connect(filt);
        filt.connect(gain);
        gain.connect(musicGain);
        osc.start(time);
        osc.stop(time + dur + 0.02);
    } catch (e) {}
}

function scheduleMusic() {
    if (!audioCtx || !musicPlaying || isMuted) return;
    const lookahead = 0.3;
    while (musicNextTime < audioCtx.currentTime + lookahead) {
        const step = musicStep % 16;
        const bar = Math.floor(musicStep / 16);

        if (step === 0 || step === 4 || step === 8 || step === 12) playKick(musicNextTime);
        if (step === 6 || step === 14) playKick(musicNextTime);
        if (step % 2 === 0) playHat(musicNextTime, step === 4 || step === 12);
        if (step === 4 || step === 12) playSnare(musicNextTime);

        if (step % 2 === 0) {
            const chordIdx = bar % MUSIC_CHORDS.length;
            const bassRoot = MUSIC_BASS[chordIdx % MUSIC_BASS.length];
            const octaveShift = (step % 4 === 0) ? 1 : 2;
            playBassNote(musicNextTime, bassRoot * octaveShift);
        }

        if (step === 0 || step === 3 || step === 6 || step === 10 || step === 13) {
            const chordIdx = bar % MUSIC_CHORDS.length;
            const chord = MUSIC_CHORDS[chordIdx];
            const noteIdx = (step + bar) % chord.length;
            playLeadNote(musicNextTime, chord[noteIdx] * 2, 0.18);
        }

        musicNextTime += MUSIC_STEP_DUR;
        musicStep++;
    }
}

function startMusic() {
    if (!audioCtx) initAudio();
    if (!audioCtx || isMuted) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    if (!musicGain) {
        musicGain = audioCtx.createGain();
        musicGain.gain.value = 0.0;
        musicGain.connect(audioCtx.destination);
    }
    musicGain.gain.setTargetAtTime(0.5, audioCtx.currentTime, 0.5);

    musicPlaying = true;
    musicStep = 0;
    musicNextTime = audioCtx.currentTime + 0.1;

    if (musicSchedulerId) clearInterval(musicSchedulerId);
    musicSchedulerId = setInterval(scheduleMusic, 80);
}

function stopMusic() {
    if (!audioCtx || !musicGain) return;
    try {
        musicGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.3);
    } catch (e) {}
    musicPlaying = false;
    if (musicSchedulerId) {
        clearInterval(musicSchedulerId);
        musicSchedulerId = null;
    }
}

// =========================================================
// MUTE
// =========================================================
function setMuted(m) {
    isMuted = m;
    if (!audioCtx) return;
    if (isMuted) {
        if (engineGain) engineGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
        if (musicGain) musicGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.1);
        muteBtn.textContent = '🔇 Ovoz';
    } else {
        if (engineGain && audioStarted) engineGain.gain.setTargetAtTime(0.13, audioCtx.currentTime, 0.1);
        if (musicGain && musicPlaying) musicGain.gain.setTargetAtTime(0.5, audioCtx.currentTime, 0.1);
        muteBtn.textContent = '🔊 Ovoz';
    }
}

// ====== LocalStorage ======
function loadHighScore() {
    try {
        const s = localStorage.getItem(STORAGE_KEY);
        const p = parseInt(s, 10);
        return isNaN(p) ? 0 : p;
    } catch (e) { return 0; }
}
function saveHighScore(v) {
    try { localStorage.setItem(STORAGE_KEY, String(v)); } catch (e) {}
}

// ====== Yordamchi ======
function randomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randomFloat(min, max) { return Math.random() * (max - min) + min; }
function updateHUD() {
    scoreEl.textContent = Math.floor(score);
    highScoreEl.textContent = highScore;
    speedEl.textContent = speed.toFixed(1);
    ammoEl.textContent = '∞';
}

/* =========================================================
   THREE.JS
   ========================================================= */
function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB);
    scene.fog = new THREE.Fog(0xB0C4DE, 60, 150);

    const rect = canvasContainer.getBoundingClientRect();
    const aspect = rect.width / rect.height || 3 / 4;
    camera = new THREE.PerspectiveCamera(70, aspect, 0.1, 300);
    camera.position.set(0, 6.5, 16);
    camera.lookAt(0, 1.2, -5);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(rect.width, rect.height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    canvasContainer.innerHTML = '';
    canvasContainer.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));

    const sun = new THREE.DirectionalLight(0xfff0d0, 1.0);
    sun.position.set(12, 28, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024;
    sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.left = -25;
    sun.shadow.camera.right = 25;
    sun.shadow.camera.top = 25;
    sun.shadow.camera.bottom = -25;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 90;
    scene.add(sun);

    scene.add(new THREE.HemisphereLight(0x7ed6df, 0x1a1a2e, 0.6));

    const spot = new THREE.PointLight(0x88ccff, 0.8, 25);
    spot.position.set(0, 5, 14);
    scene.add(spot);

    createRoad();
    createSideObjects();
    createPlayerCar();

    window.addEventListener('resize', onResize);
}

function onResize() {
    if (!renderer || !camera) return;
    const rect = canvasContainer.getBoundingClientRect();
    camera.aspect = rect.width / rect.height || 3 / 4;
    camera.updateProjectionMatrix();
    renderer.setSize(rect.width, rect.height);
}

/* =========================================================
   YO'L
   ========================================================= */
function createRoad() {
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH + 1.2, 420);
    const roadMat = new THREE.MeshStandardMaterial({
        color: 0x2c3e50, roughness: 0.9, metalness: 0.05
    });
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.z = -190;
    road.receiveShadow = true;
    scene.add(road);

    const grassGeo = new THREE.PlaneGeometry(60, 420);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x1a472a, roughness: 1 });
    const grassL = new THREE.Mesh(grassGeo, grassMat);
    grassL.rotation.x = -Math.PI / 2;
    grassL.position.set(-ROAD_WIDTH / 2 - 30, -0.02, -190);
    grassL.receiveShadow = true;
    scene.add(grassL);
    const grassR = grassL.clone();
    grassR.position.x = ROAD_WIDTH / 2 + 30;
    scene.add(grassR);

    const dashMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.8, emissive: 0x222222
    });
    for (let lane = 1; lane < LANE_COUNT; lane++) {
        const x = -ROAD_WIDTH / 2 + lane * LANE_WIDTH;
        for (let i = 0; i < 50; i++) {
            const dashGeo = new THREE.PlaneGeometry(0.18, 2.6);
            const dash = new THREE.Mesh(dashGeo, dashMat);
            dash.rotation.x = -Math.PI / 2;
            dash.position.set(x, 0.01, -i * 6);
            scene.add(dash);
            roadSegments.push(dash);
        }
    }

    const edgeMat = new THREE.MeshStandardMaterial({
        color: 0xfeca57, emissive: 0x332200
    });
    [-ROAD_WIDTH / 2 + 0.15, ROAD_WIDTH / 2 - 0.15].forEach((x) => {
        const edgeGeo = new THREE.PlaneGeometry(0.25, 420);
        const edge = new THREE.Mesh(edgeGeo, edgeMat);
        edge.rotation.x = -Math.PI / 2;
        edge.position.set(x, 0.02, -190);
        scene.add(edge);
    });
}

/* =========================================================
   YON OBYEKTLAR
   ========================================================= */
function createSideObjects() {
    const colors = [0x27ae60, 0x2ecc71, 0x16a085, 0x34495e];
    for (let i = 0; i < 70; i++) {
        const isTree = Math.random() > 0.5;
        const side = Math.random() > 0.5 ? 1 : -1;
        const x = side * (ROAD_WIDTH / 2 + randomFloat(3, 16));
        const z = -randomFloat(0, 400);

        if (isTree) {
            const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2, 6);
            const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d4037, roughness: 1 });
            const trunk = new THREE.Mesh(trunkGeo, trunkMat);
            trunk.position.set(x, 1, z);
            trunk.castShadow = true;
            scene.add(trunk);
            sideObjects.push(trunk);

            const crownGeo = new THREE.SphereGeometry(randomFloat(0.8, 1.4), 8, 6);
            const crownMat = new THREE.MeshStandardMaterial({
                color: colors[randomInt(0, colors.length - 1)], roughness: 0.9
            });
            const crown = new THREE.Mesh(crownGeo, crownMat);
            crown.position.set(x, 2.6, z);
            crown.castShadow = true;
            scene.add(crown);
            sideObjects.push(crown);
        } else {
            const w = randomFloat(1.5, 3.5);
            const h = randomFloat(2, 6);
            const geo = new THREE.BoxGeometry(w, h, w);
            const mat = new THREE.MeshStandardMaterial({
                color: colors[randomInt(0, colors.length - 1)],
                roughness: 0.8, metalness: 0.1
            });
            const box = new THREE.Mesh(geo, mat);
            box.position.set(x, h / 2, z);
            box.castShadow = true;
            box.receiveShadow = true;
            scene.add(box);
            sideObjects.push(box);
        }
    }
}

/* =========================================================
   SUPERCAR MODELI
   ========================================================= */
function buildSupercar(bodyColor, accentColor) {
    const car = new THREE.Group();

    const bodyMat = new THREE.MeshStandardMaterial({
        color: bodyColor,
        metalness: 0.85,
        roughness: 0.18,
        emissive: bodyColor,
        emissiveIntensity: 0.12
    });

    const lowerGeo = new THREE.BoxGeometry(2.0, 0.35, 3.6);
    const lower = new THREE.Mesh(lowerGeo, bodyMat);
    lower.position.y = 0.35;
    lower.castShadow = true;
    lower.receiveShadow = true;
    car.add(lower);

    const midGeo = new THREE.BoxGeometry(1.85, 0.4, 3.2);
    const mid = new THREE.Mesh(midGeo, bodyMat);
    mid.position.y = 0.7;
    mid.castShadow = true;
    car.add(mid);

    const hoodGeo = new THREE.BoxGeometry(1.7, 0.22, 1.2);
    const hood = new THREE.Mesh(hoodGeo, bodyMat);
    hood.position.set(0, 0.85, -1.1);
    hood.castShadow = true;
    car.add(hood);

    const rearGeo = new THREE.BoxGeometry(1.75, 0.25, 0.9);
    const rear = new THREE.Mesh(rearGeo, bodyMat);
    rear.position.set(0, 0.9, 1.3);
    rear.castShadow = true;
    car.add(rear);

    const spoilerMat = new THREE.MeshStandardMaterial({
        color: 0x111111, metalness: 0.5, roughness: 0.4
    });
    const spoilerGeo = new THREE.BoxGeometry(2.0, 0.06, 0.35);
    const spoiler = new THREE.Mesh(spoilerGeo, spoilerMat);
    spoiler.position.set(0, 1.15, 1.65);
    spoiler.castShadow = true;
    car.add(spoiler);

    const spoilerL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.25), spoilerMat);
    spoilerL.position.set(-0.7, 1.0, 1.6);
    car.add(spoilerL);
    const spoilerR = spoilerL.clone();
    spoilerR.position.x = 0.7;
    car.add(spoilerR);

    const cabinGeo = new THREE.BoxGeometry(1.3, 0.5, 1.7);
    const cabinMat = new THREE.MeshStandardMaterial({
        color: 0x1a1a2e, metalness: 0.7, roughness: 0.15
    });
    const cabin = new THREE.Mesh(cabinGeo, cabinMat);
    cabin.position.set(0, 1.15, 0.15);
    cabin.rotation.x = 0.06;
    cabin.castShadow = true;
    car.add(cabin);

    const winMat = new THREE.MeshStandardMaterial({
        color: 0x7ed6df,
        metalness: 0.95,
        roughness: 0.05,
        emissive: 0x0a3a3a,
        emissiveIntensity: 0.7
    });
    const windGeo = new THREE.BoxGeometry(1.22, 0.42, 0.06);
    const wind = new THREE.Mesh(windGeo, winMat);
    wind.position.set(0, 1.2, -0.7);
    wind.rotation.x = -0.35;
    car.add(wind);

    const headMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffffcc, emissiveIntensity: 2.5
    });
    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.1), headMat);
    headL.position.set(-0.65, 0.78, -1.81);
    car.add(headL);
    const headR = headL.clone();
    headR.position.x = 0.65;
    car.add(headR);

    const tailMat = new THREE.MeshStandardMaterial({
        color: 0xff2a2a, emissive: 0xff0000, emissiveIntensity: 2.0
    });
    const tail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.08), tailMat);
    tail.position.set(0, 0.9, 1.81);
    car.add(tail);

    const accentMat = new THREE.MeshStandardMaterial({
        color: accentColor, metalness: 0.9, roughness: 0.2,
        emissive: accentColor, emissiveIntensity: 0.3
    });
    const accentL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 2.6), accentMat);
    accentL.position.set(-1.0, 0.55, 0);
    car.add(accentL);
    const accentR = accentL.clone();
    accentR.position.x = 1.0;
    car.add(accentR);

    const wheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.4, 18);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.7 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 1.0, roughness: 0.15 });

    [
        [-1.05, 0.5, -1.15],
        [1.05, 0.5, -1.15],
        [-1.05, 0.5, 1.15],
        [1.05, 0.5, 1.15]
    ].forEach(([x, y, z]) => {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(x, y, z);
        w.castShadow = true;
        car.add(w);

        const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.28, 0.42, 12), rimMat
        );
        rim.rotation.z = Math.PI / 2;
        rim.position.set(x, y, z);
        car.add(rim);

        const hub = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.12, 0.43, 8),
            new THREE.MeshStandardMaterial({ color: 0x666666, metalness: 0.8, roughness: 0.4 })
        );
        hub.rotation.z = Math.PI / 2;
        hub.position.set(x, y, z);
        car.add(hub);
    });

    const shGeo = new THREE.CircleGeometry(1.4, 24);
    const shMat = new THREE.MeshBasicMaterial({
        color: 0x000000, transparent: true, opacity: 0.45
    });
    const shadow = new THREE.Mesh(shGeo, shMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.02;
    car.add(shadow);

    return car;
}

/* =========================================================
   O'YINCHI MASHINASI + PULEMYOT
   ========================================================= */
function createPlayerCar() {
    playerCar = buildSupercar(0x0abde3, 0x48dbfb);
    playerCar.position.set(0, 0, 9);

    // Pulemyot minorasi (mashina ustida)
    const turretMat = new THREE.MeshStandardMaterial({
        color: 0x2c2c2c, metalness: 0.85, roughness: 0.3
    });
    const baseGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.18, 12);
    const base = new THREE.Mesh(baseGeo, turretMat);
    base.position.set(0, 1.45, 0.3);
    base.castShadow = true;
    playerCar.add(base);

    const barrelGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.9, 10);
    const barrel = new THREE.Mesh(barrelGeo, turretMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.55, -0.2);
    barrel.castShadow = true;
    playerCar.add(barrel);

    // Barrel uchi (qizil nuqta)
    const tipMat = new THREE.MeshStandardMaterial({
        color: 0xff2a2a, emissive: 0xff0000, emissiveIntensity: 2.0
    });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), tipMat);
    tip.position.set(0, 1.55, -0.65);
    playerCar.add(tip);

    scene.add(playerCar);
}

/* =========================================================
   O'Q YARATISH
   ========================================================= */
function spawnBullet() {
    if (!playerCar) return;

    // O'q: yorqin sariq-kok silindr
    const geo = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8);
    const mat = new THREE.MeshStandardMaterial({
        color: 0xfff200,
        emissive: 0xffaa00,
        emissiveIntensity: 3.0,
        metalness: 0.9,
        roughness: 0.1
    });
    const bullet = new THREE.Mesh(geo, mat);
    bullet.rotation.x = Math.PI / 2;

    // Mashina oldidan o'q chiqadi
    bullet.position.set(
        playerCar.position.x,
        1.55,
        playerCar.position.z - 1.9
    );

    bullet.userData = {
        damage: BULLET_DAMAGE,
        life: 2.0
    };

    scene.add(bullet);
    bullets.push(bullet);

    playGunSound();
}

/* =========================================================
   PORTLASH EFFEKTI
   ========================================================= */
function createExplosion(x, y, z) {
    const count = 14;
    for (let i = 0; i < count; i++) {
        const geo = new THREE.SphereGeometry(randomFloat(0.1, 0.25), 6, 6);
        const mat = new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? 0xff6600 : 0xffdd00,
            transparent: true,
            opacity: 1.0
        });
        const particle = new THREE.Mesh(geo, mat);
        particle.position.set(x, y + randomFloat(0, 0.5), z);
        particle.userData = {
            vx: randomFloat(-4, 4),
            vy: randomFloat(2, 6),
            vz: randomFloat(-4, 4),
            life: 0.7,
            maxLife: 0.7
        };
        scene.add(particle);
        sideObjects.push(particle); // qayta ishlatish uchun
    }
    playExplosionSound();
}

/* =========================================================
   TO'SIQ
   ========================================================= */
function spawnObstacle() {
    const lane = randomInt(0, LANE_COUNT - 1);
    const x = -ROAD_WIDTH / 2 + lane * LANE_WIDTH + LANE_WIDTH / 2;

    const colorChoices = [0xe74c3c, 0xe67e22, 0x9b59b6, 0xf39c12, 0x1dd1a1];
    const baseColor = colorChoices[randomInt(0, colorChoices.length - 1)];

    const group = buildSupercar(baseColor, 0xffffff);
    group.position.set(x, 0, -110);
    group.userData = {
        whooshed: false,
        hp: OBSTACLE_HP,
        maxHp: OBSTACLE_HP,
        isExploding: false
    };
    scene.add(group);
    obstacles.push(group);
}

/* =========================================================
   KAMERA
   ========================================================= */
function updateCamera() {
    if (!playerCar || !camera) return;
    const targetX = playerCar.position.x * 0.4;
    camera.position.x += (targetX - camera.position.x) * 0.12;
    camera.position.y = 6.5 + Math.sin(performance.now() * 0.003) * 0.08;
    camera.position.z = 16;
    const lookAtX = playerCar.position.x * 0.5;
    camera.lookAt(lookAtX, 1.2, playerCar.position.z - 18);
}

/* =========================================================
   BOSHLASH / TUGASH
   ========================================================= */
function startGame() {
    unlockAudio();
    if (!scene) initThree();

    obstacles.forEach((o) => scene.remove(o));
    obstacles.length = 0;
    bullets.forEach((b) => scene.remove(b));
    bullets.length = 0;

    gameState = 'playing';
    score = 0;
    speed = 1;
    forwardSpeed = BASE_FORWARD_SPEED;
    lastSpawnTime = 0;
    elapsedTime = 0;
    lastFireTime = 0;

    playerCar.position.set(0, 0, 9);
    playerCar.rotation.z = 0;

    startScreen.classList.add('hidden');
    gameOverScreen.classList.add('hidden');
    updateHUD();

    startEngineSound();
    startMusic();

    if (animationId) {
        cancelAnimationFrame(animationId);
        animationId = null;
    }
    if (clock) clock.stop();
    clock = new THREE.Clock();
    animate();
}

function endGame() {
    gameState = 'gameover';

    stopEngineSound();
    stopMusic();
    playCrashSound();

    const finalScore = Math.floor(score);
    const isNewRecord = finalScore > highScore;

    if (isNewRecord) {
        highScore = finalScore;
        saveHighScore(highScore);
        newRecordEl.classList.remove('hidden');
        setTimeout(() => playRecordSound(), 500);
    } else {
        newRecordEl.classList.add('hidden');
    }

    finalScoreEl.textContent = finalScore;
    finalHighScoreEl.textContent = highScore;
    highScoreEl.textContent = highScore;

    gameOverScreen.classList.remove('hidden');
}

/* =========================================================
   UPDATE — pulemyot logikasi bilan
   ========================================================= */
function update(delta) {
    if (gameState !== 'playing') return;

    elapsedTime += delta;

    // Old/orqa harakat
    const longDelta = LONGITUDINAL_SPEED * delta;
    if (keys.up) playerCar.position.z -= longDelta;
    if (keys.down) playerCar.position.z += longDelta;
    playerCar.position.z = Math.max(MIN_PLAYER_Z, Math.min(MAX_PLAYER_Z, playerCar.position.z));

    let zFactor = 1.0;
    if (keys.up) zFactor = 1.25;
    else if (keys.down) zFactor = 0.8;
    const posRatio = (MAX_PLAYER_Z - playerCar.position.z) / (MAX_PLAYER_Z - MIN_PLAYER_Z);
    const posBonus = 0.85 + posRatio * 0.3;
    const effectiveForward = forwardSpeed * zFactor * posBonus;

    // Yon harakat
    const lateralDelta = LATERAL_SPEED * delta;
    if (keys.left) playerCar.position.x -= lateralDelta;
    if (keys.right) playerCar.position.x += lateralDelta;
    const halfRoad = ROAD_WIDTH / 2 - 1.0;
    playerCar.position.x = Math.max(-halfRoad, Math.min(halfRoad, playerCar.position.x));

    // Pulemyotdan o'q uzish
    if (keys.fire && elapsedTime - lastFireTime > FIRE_COOLDOWN) {
        spawnBullet();
        lastFireTime = elapsedTime;
    }

    // O'qlarni yangilash
    for (let i = bullets.length - 1; i >= 0; i--) {
        const b = bullets[i];
        b.position.z -= BULLET_SPEED * delta;
        b.userData.life -= delta;

        // To'siqlar bilan kolliziya
        let hit = false;
        for (let j = obstacles.length - 1; j >= 0; j--) {
            const obs = obstacles[j];
            if (obs.userData.isExploding) continue;

            const dx = Math.abs(b.position.x - obs.position.x);
            const dz = Math.abs(b.position.z - obs.position.z);
            if (dx < 1.4 && dz < 2.2) {
                obs.userData.hp -= b.userData.damage;
                hit = true;

                // Kichik hit effekti
                if (obs.userData.hp > 0) {
                    // To'siq qizil rangga o'tadi
                    obs.children.forEach((c) => {
                        if (c.material && c.material.color && c.material.emissive) {
                            c.material.emissive.setHex(0x880000);
                            c.material.emissiveIntensity = 1.5;
                        }
                    });
                } else {
                    // Yo'q qilindi
                    obs.userData.isExploding = true;
                    createExplosion(obs.position.x, 1.0, obs.position.z);
                    scene.remove(obs);
                    obstacles.splice(j, 1);
                    // O'q uchun ball
                    score += 25;
                }
                break;
            }
        }

        // O'qni o'chirish
        if (hit || b.userData.life <= 0 || b.position.z < -120) {
            scene.remove(b);
            bullets.splice(i, 1);
        }
    }

    // Ball va tezlik
    score += delta * 18 * (effectiveForward / BASE_FORWARD_SPEED);
    speed = 1 + Math.floor(score / 100) * 0.5;
    forwardSpeed = Math.min(
        MAX_SPEED,
        BASE_FORWARD_SPEED + Math.floor(score / 100) * SPEED_INCREASE_PER_100
    );

    // Yo'l scroll
    const scroll = effectiveForward * delta;
    roadSegments.forEach((dash) => {
        dash.position.z += scroll;
        if (dash.position.z > 10) dash.position.z -= 300;
    });

    // Yon obyektlar (portlash zarralari ham)
    for (let i = sideObjects.length - 1; i >= 0; i--) {
        const obj = sideObjects[i];
        if (obj.userData && obj.userData.vx !== undefined) {
            // Portlash zarralari
            obj.userData.life -= delta;
            obj.position.x += obj.userData.vx * delta;
            obj.position.y += obj.userData.vy * delta;
            obj.position.z += obj.userData.vz * delta;
            obj.userData.vy -= 9 * delta;
            obj.material.opacity = Math.max(0, obj.userData.life / obj.userData.maxLife);
            if (obj.userData.life <= 0) {
                scene.remove(obj);
                sideObjects.splice(i, 1);
            }
        } else {
            // Oddiy scroll
            obj.position.z += scroll;
            if (obj.position.z > 15) obj.position.z -= 420;
        }
    }

    // To'siq yaratish
    const spawnInterval = Math.max(0.35, 0.9 - Math.floor(score / 100) * 0.15);
    if (elapsedTime - lastSpawnTime > spawnInterval) {
        spawnObstacle();
        lastSpawnTime = elapsedTime;
    }

    // To'siqlarni yangilash
    for (let i = obstacles.length - 1; i >= 0; i--) {
        const obs = obstacles[i];
        if (obs.userData.isExploding) continue;
        obs.position.z += scroll;

        // Whoosh
        if (!obs.userData.whooshed) {
            const dzNear = Math.abs(obs.position.z - playerCar.position.z);
            const dxNear = Math.abs(obs.position.x - playerCar.position.x);
            if (dzNear < 6 && dxNear < 4) {
                const intensity = Math.max(0.4, 1 - dzNear / 8);
                playWhooshSound(intensity);
                obs.userData.whooshed = true;
            }
        }

        // Kolliziya
        const dx = Math.abs(obs.position.x - playerCar.position.x);
        const dz = Math.abs(obs.position.z - playerCar.position.z);
        if (dx < 1.6 && dz < 2.8) {
            endGame();
            return;
        }

        if (obs.position.z > 20) {
            scene.remove(obs);
            obstacles.splice(i, 1);
        }
    }

    // Mashina egilishi
    const targetTilt = keys.left ? 0.08 : keys.right ? -0.08 : 0;
    playerCar.rotation.z += (targetTilt - playerCar.rotation.z) * 0.15;

    updateCamera();
    updateEngineSound();
    updateHUD();
}

/* =========================================================
   ANIMATSIYA
   ========================================================= */
function animate() {
    if (!renderer || !scene || !camera) return;

    const delta = Math.min(clock.getDelta(), 0.05);

    if (gameState === 'playing') {
        update(delta);
    }

    renderer.render(scene, camera);

    if (gameState === 'playing') {
        animationId = requestAnimationFrame(animate);
    } else {
        animationId = null;
    }
}

/* =========================================================
   KLAVIATURA
   ========================================================= */
document.addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) {
        e.preventDefault();
    }
    if (key === 'arrowleft' || key === 'a') keys.left = true;
    if (key === 'arrowright' || key === 'd') keys.right = true;
    if (key === 'arrowup' || key === 'w') keys.up = true;
    if (key === 'arrowdown' || key === 's') keys.down = true;
    if (key === ' ' || key === 'j') keys.fire = true;

    if ((key === 'enter') && (gameState === 'menu' || gameState === 'gameover')) {
        startGame();
    }
});

document.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (key === 'arrowleft' || key === 'a') keys.left = false;
    if (key === 'arrowright' || key === 'd') keys.right = false;
    if (key === 'arrowup' || key === 'w') keys.up = false;
    if (key === 'arrowdown' || key === 's') keys.down = false;
    if (key === ' ' || key === 'j') keys.fire = false;
});

/* =========================================================
   MOBIL TUGMALAR
   ========================================================= */
function bindHoldButton(el, keyName) {
    if (!el) return;
    const start = (e) => { e.preventDefault(); keys[keyName] = true; };
    const end = (e) => { e.preventDefault(); keys[keyName] = false; };
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', end);
    el.addEventListener('mouseleave', end);
    el.addEventListener('touchstart', start, { passive: false });
    el.addEventListener('touchend', end, { passive: false });
    el.addEventListener('touchcancel', end, { passive: false });
}

bindHoldButton(document.getElementById('leftBtn'), 'left');
bindHoldButton(document.getElementById('rightBtn'), 'right');
bindHoldButton(document.getElementById('upBtn'), 'up');
bindHoldButton(document.getElementById('downBtn'), 'down');
bindHoldButton(document.getElementById('fireBtn'), 'fire');

/* =========================================================
   TUGMALAR
   ========================================================= */
startBtn.addEventListener('click', () => {
    unlockAudio();
    startGame();
});
restartBtn.addEventListener('click', () => {
    unlockAudio();
    startGame();
});

resetRecordBtn.addEventListener('click', () => {
    if (confirm('Rekordni haqiqatan ham tozalamoqchimisiz?')) {
        highScore = 0;
        saveHighScore(0);
        highScoreEl.textContent = '0';
        finalHighScoreEl.textContent = '0';
    }
});

muteBtn.addEventListener('click', () => {
    unlockAudio();
    setMuted(!isMuted);
});

/* =========================================================
   BOSHLANG'ICH HOLAT
   ========================================================= */
highScoreEl.textContent = highScore;
finalHighScoreEl.textContent = highScore;
updateHUD();

document.addEventListener('DOMContentLoaded', () => {
    initThree();
    renderer.render(scene, camera);
});