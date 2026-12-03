// 宣告全域變數：Three.js 場景、攝影機、渲染器與滑鼠射線工具
let scene;
let camera;
let renderer;
let raycaster;
let pointerNDC;

// 宣告相機球座標參數（右上方 45 度俯瞰視角）
let yaw = Math.PI / 4;
let pitch = Math.PI / 4.2;
let radius = 34;

// 宣告觀察目標點（福隆群島中心）
const target = new THREE.Vector3(3.5, 0.5, 2.5);

// 宣告滑鼠拖曳狀態與點擊位移門檻
let isDragging = false;
let prevMouseX = 0;
let prevMouseY = 0;
let dragDistance = 0;

// 宣告遊戲是否已開始
let gameStarted = false;

// 記錄目前正在作答的集章點物件
let activeQuizStation = null;

// 預設玩家設定值
const playerConfig = {
  nickname: '福隆旅人',
  shirtColor: 0xFF7043,
  hairColor: 0xFF4081,
  hasHat: true,
  hatColor: 0xFDD835,
  hasBackpack: true,
  hasPet: true,
  hasFishingRod: true
};

// 色彩選項清單
const colorSwatches = [
  { label: '珊瑚橘', hex: 0xFF7043, css: '#FF7043' },
  { label: '海洋藍', hex: 0x039BE5, css: '#039BE5' },
  { label: '霓虹粉', hex: 0xFF007F, css: '#FF007F' },
  { label: '陽光黃', hex: 0xFDD835, css: '#FDD835' },
  { label: '薄荷綠', hex: 0x00E676, css: '#00E676' },
  { label: '紫羅蘭', hex: 0xAB47BC, css: '#AB47BC' }
];

// 顯示互動提示訊息列
function showActionToast(msg) {
  const toast = document.getElementById('player-action-toast');
  if (!toast) return;
  toast.textContent = msg;
  toast.style.opacity = '1';
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => {
    toast.style.opacity = '0';
  }, 3200);
}

// 更新左上角 5 個集章打勾進度與全部答對完成訊息
function updateStampProgressUI() {
  const slotsContainer = document.getElementById('stamp-check-slots');
  const countText = document.getElementById('stamp-progress-count');
  const completeBanner = document.getElementById('stamp-complete-banner');
  if (!slotsContainer || !countText || !completeBanner) return;

  const list = Array.isArray(stampStations) ? stampStations : [];
  const total = list.length || 5;
  let solved = 0;

  slotsContainer.innerHTML = '';
  for (let i = 0; i < total; i++) {
    const done = Boolean(list[i] && list[i].completed);
    if (done) solved += 1;

    const slot = document.createElement('div');
    slot.className = 'stamp-check-slot' + (done ? ' checked' : '');
    slot.title = list[i] ? list[i].title : `集章點 ${i + 1}`;
    slot.textContent = done ? '✓' : `${i + 1}`;
    slotsContainer.appendChild(slot);
  }

  countText.textContent = `${solved} / ${total}`;

  if (solved >= total && total > 0) {
    completeBanner.style.display = 'block';
    completeBanner.textContent = '🎉 恭喜完成全部 5 題福隆知識集章！';
  } else {
    completeBanner.style.display = 'none';
  }
}

// 開啟指定集章點的四選一福隆知識考題視窗
function openQuizModal(station) {
  if (!station) return;
  if (station.completed) {
    showActionToast(`「${station.title}」已經答對並蓋上實心橘色印章囉！`);
    return;
  }

  activeQuizStation = station;
  const modal = document.getElementById('fulong-quiz-modal');
  const titleEl = document.getElementById('quiz-station-title');
  const questionEl = document.getElementById('quiz-question-text');
  const optionsEl = document.getElementById('quiz-options-box');
  const feedbackEl = document.getElementById('quiz-feedback-box');

  if (!modal || !titleEl || !questionEl || !optionsEl || !feedbackEl) return;

  titleEl.textContent = `集章點：${station.title}`;
  questionEl.textContent = station.question;
  feedbackEl.textContent = '';
  feedbackEl.className = 'quiz-feedback';
  optionsEl.innerHTML = '';

  const labels = ['A', 'B', 'C', 'D'];
  station.options.forEach((optText, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'quiz-option-btn';
    btn.textContent = `${labels[idx]}. ${optText}`;

    btn.addEventListener('click', () => {
      if (idx === station.answerIndex) {
        // 答對：原本空心橘色圓圈轉為實心橘色圓圈，左上角顯示打勾進度
        if (typeof markStampStationCompleted === 'function') {
          markStampStationCompleted(station.id);
        }
        updateStampProgressUI();

        feedbackEl.className = 'quiz-feedback correct';
        feedbackEl.textContent = '✓ 答對了！地點已更新為實心橘色圓圈，左上角已打勾！';

        optionsEl.querySelectorAll('button').forEach((b) => {
          b.disabled = true;
        });
        btn.classList.add('is-correct');

        setTimeout(() => {
          closeQuizModal();
          const allDone = Array.isArray(stampStations) && stampStations.every((s) => s.completed);
          if (allDone) {
            showActionToast('🎉 5 題全部答對，福隆集章挑戰圓滿完成！');
          } else {
            showActionToast(`「${station.title}」集章成功（✓）！`);
          }
        }, 900);
      } else {
        // 答錯：顯示打叉符號 ✗，可重新作答
        btn.classList.add('is-wrong');
        feedbackEl.className = 'quiz-feedback wrong';
        feedbackEl.textContent = '✗ 答錯了！再試試看其他選項吧！';
      }
    });

    optionsEl.appendChild(btn);
  });

  modal.style.display = 'flex';
}

// 關閉考題視窗
function closeQuizModal() {
  activeQuizStation = null;
  const modal = document.getElementById('fulong-quiz-modal');
  if (modal) {
    modal.style.display = 'none';
  }
}

// 觸發附近集章點考題（若玩家靠近任一集章點即開啟考題）
function triggerNearbyQuiz() {
  if (!gameStarted || typeof findNearbyStampStation !== 'function') return;
  const near = findNearbyStampStation(4.2);
  if (!near) {
    showActionToast('走到地圖上的橘色圓圈集章點附近（或直接點擊橘色圓圈）即可作答！');
    return;
  }
  openQuizModal(near);
}

// 建立開局中央角色設定視窗、左上角集章進度條、考題彈窗與右下角互動按鈕列
function createPlayerSetupModal() {
  if (document.getElementById('player-setup-overlay')) return;

  const style = document.createElement('style');
  style.textContent = `
    #player-setup-overlay {
      position: fixed;
      inset: 0;
      background: rgba(10, 18, 36, 0.58);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
    }
    #player-setup-card {
      width: min(92vw, 430px);
      background: #FFFDF8;
      color: #263238;
      border-radius: 20px;
      padding: 22px 24px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
      border: 3px solid #FFD54F;
    }
    #player-setup-card h2 {
      margin: 0 0 14px;
      font-size: 20px;
      text-align: center;
      color: #1A237E;
    }
    .setup-row {
      margin-bottom: 13px;
    }
    .setup-label {
      display: block;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 6px;
      color: #37474F;
    }
    #player-nickname-input {
      width: 100%;
      box-sizing: border-box;
      padding: 9px 12px;
      border-radius: 10px;
      border: 2px solid #CFD8DC;
      font-size: 14px;
      outline: none;
    }
    #player-nickname-input:focus {
      border-color: #039BE5;
    }
    .swatch-group {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .color-swatch-btn {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      border: 3px solid transparent;
      cursor: pointer;
      transition: transform 0.15s ease, border-color 0.15s ease;
    }
    .color-swatch-btn.active {
      border-color: #1A237E;
      transform: scale(1.14);
    }
    .toggle-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .toggle-chip {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 8px 10px;
      border-radius: 10px;
      background: #ECEFF1;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      user-select: none;
    }
    .toggle-chip input {
      accent-color: #039BE5;
      width: 16px;
      height: 16px;
      cursor: pointer;
    }
    #start-adventure-btn {
      width: 100%;
      margin-top: 8px;
      padding: 11px 16px;
      border: none;
      border-radius: 12px;
      background: linear-gradient(135deg, #00ACC1, #039BE5);
      color: #FFFFFF;
      font-size: 16px;
      font-weight: 700;
      cursor: pointer;
      box-shadow: 0 6px 16px rgba(3, 155, 229, 0.35);
    }
    #start-adventure-btn:hover {
      filter: brightness(1.06);
    }
    #stamp-progress-panel {
      position: fixed;
      left: 14px;
      top: 14px;
      background: rgba(15, 23, 42, 0.86);
      color: #FFFFFF;
      border: 2px solid #FF6D00;
      border-radius: 14px;
      padding: 10px 14px;
      z-index: 150;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.25);
    }
    .stamp-progress-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 8px;
      color: #FFAB40;
    }
    #stamp-check-slots {
      display: flex;
      gap: 6px;
    }
    .stamp-check-slot {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: 2px dashed #FF6D00;
      background: rgba(255, 109, 0, 0.12);
      color: #FFAB40;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      font-weight: 800;
      transition: all 0.2s ease;
    }
    .stamp-check-slot.checked {
      border: 2px solid #FF6D00;
      background: #FF6D00;
      color: #FFFFFF;
      transform: scale(1.06);
    }
    #stamp-complete-banner {
      display: none;
      margin-top: 8px;
      padding: 6px 10px;
      border-radius: 8px;
      background: linear-gradient(135deg, #FF6D00, #FF9100);
      color: #FFFFFF;
      font-size: 12px;
      font-weight: 800;
    }
    #fulong-quiz-modal {
      position: fixed;
      inset: 0;
      background: rgba(10, 18, 36, 0.55);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 9500;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
    }
    #fulong-quiz-card {
      width: min(92vw, 440px);
      background: #FFFDF8;
      color: #1E293B;
      border-radius: 18px;
      padding: 20px 22px;
      border: 3px solid #FF6D00;
      box-shadow: 0 20px 45px rgba(0, 0, 0, 0.35);
    }
    #quiz-station-title {
      font-size: 13px;
      font-weight: 700;
      color: #E65100;
      margin-bottom: 4px;
    }
    #quiz-question-text {
      margin: 0 0 14px;
      font-size: 17px;
      font-weight: 800;
      line-height: 1.45;
      color: #0F172A;
    }
    #quiz-options-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .quiz-option-btn {
      text-align: left;
      padding: 10px 14px;
      border-radius: 11px;
      border: 2px solid #CBD5E1;
      background: #FFFFFF;
      color: #1E293B;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .quiz-option-btn:hover:not(:disabled) {
      border-color: #FF6D00;
      background: #FFF3E0;
    }
    .quiz-option-btn.is-correct {
      border-color: #2E7D32;
      background: #E8F5E9;
      color: #1B5E20;
    }
    .quiz-option-btn.is-wrong {
      border-color: #C62828;
      background: #FFEBEE;
      color: #B71C1C;
    }
    .quiz-feedback {
      margin-top: 12px;
      min-height: 22px;
      font-size: 14px;
      font-weight: 800;
    }
    .quiz-feedback.correct {
      color: #2E7D32;
    }
    .quiz-feedback.wrong {
      color: #D32F2F;
    }
    #close-quiz-btn {
      margin-top: 10px;
      width: 100%;
      padding: 8px 12px;
      border: none;
      border-radius: 10px;
      background: #E2E8F0;
      color: #334155;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    #player-hud-tip {
      position: fixed;
      left: 14px;
      bottom: 14px;
      background: rgba(20, 28, 45, 0.78);
      color: #FFFFFF;
      padding: 8px 12px;
      border-radius: 10px;
      font-size: 12px;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
      pointer-events: none;
      z-index: 100;
    }
    #player-action-bar {
      position: fixed;
      right: 14px;
      bottom: 14px;
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      z-index: 120;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
    }
    .world-action-btn {
      padding: 9px 13px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-radius: 12px;
      background: rgba(18, 28, 48, 0.85);
      color: #FFFFFF;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      backdrop-filter: blur(4px);
      transition: transform 0.12s ease, background 0.15s ease;
    }
    .world-action-btn:hover {
      transform: translateY(-2px);
      background: rgba(3, 155, 229, 0.92);
    }
    #player-action-toast {
      position: fixed;
      left: 50%;
      top: 22px;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.88);
      color: #FFFDE7;
      border: 2px solid #FFD54F;
      padding: 9px 18px;
      border-radius: 999px;
      font-size: 14px;
      font-weight: 700;
      opacity: 0;
      transition: opacity 0.25s ease;
      pointer-events: none;
      z-index: 200;
      font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif;
    }
  `;
  document.head.appendChild(style);

  // 左上角集章打勾進度面板
  const progressPanel = document.createElement('div');
  progressPanel.id = 'stamp-progress-panel';
  progressPanel.innerHTML = `
    <div class="stamp-progress-header">
      <span>福隆知識集章進度</span>
      <span id="stamp-progress-count">0 / 5</span>
    </div>
    <div id="stamp-check-slots"></div>
    <div id="stamp-complete-banner"></div>
  `;
  document.body.appendChild(progressPanel);

  // 四選一福隆知識考題視窗
  const quizModal = document.createElement('div');
  quizModal.id = 'fulong-quiz-modal';
  quizModal.innerHTML = `
    <div id="fulong-quiz-card">
      <div id="quiz-station-title"></div>
      <h3 id="quiz-question-text"></h3>
      <div id="quiz-options-box"></div>
      <div id="quiz-feedback-box" class="quiz-feedback"></div>
      <button id="close-quiz-btn" type="button">稍後再答</button>
    </div>
  `;
  document.body.appendChild(quizModal);
  document.getElementById('close-quiz-btn').addEventListener('click', closeQuizModal);

  // 開局角色設定視窗
  const overlay = document.createElement('div');
  overlay.id = 'player-setup-overlay';
  overlay.innerHTML = `
    <div id="player-setup-card">
      <h2>設定你的福隆探險角色</h2>
      <div class="setup-row">
        <label class="setup-label" for="player-nickname-input">玩家暱稱</label>
        <input id="player-nickname-input" type="text" maxlength="12" value="${playerConfig.nickname}" placeholder="輸入暱稱..." />
      </div>
      <div class="setup-row">
        <span class="setup-label">上衣顏色</span>
        <div class="swatch-group" id="shirt-swatches"></div>
      </div>
      <div class="setup-row">
        <span class="setup-label">頭髮顏色</span>
        <div class="swatch-group" id="hair-swatches"></div>
      </div>
      <div class="setup-row">
        <span class="setup-label">裝備與夥伴</span>
        <div class="toggle-grid">
          <label class="toggle-chip"><input type="checkbox" id="opt-hat" ${playerConfig.hasHat ? 'checked' : ''} /> 戴帽子</label>
          <label class="toggle-chip"><input type="checkbox" id="opt-backpack" ${playerConfig.hasBackpack ? 'checked' : ''} /> 背背包</label>
          <label class="toggle-chip"><input type="checkbox" id="opt-pet" ${playerConfig.hasPet ? 'checked' : ''} /> 帶寵物</label>
          <label class="toggle-chip"><input type="checkbox" id="opt-rod" ${playerConfig.hasFishingRod ? 'checked' : ''} /> 帶釣竿</label>
        </div>
      </div>
      <button id="start-adventure-btn" type="button">開始冒險</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const hudTip = document.createElement('div');
  hudTip.id = 'player-hud-tip';
  hudTip.textContent = '點擊橘色集章圈或按 E 作答｜快捷鍵：F 釣魚、S 衝浪、C 搭郵輪、N 夜店';
  document.body.appendChild(hudTip);

  const actionBar = document.createElement('div');
  actionBar.id = 'player-action-bar';
  actionBar.innerHTML = `
    <button class="world-action-btn" id="btn-quiz" type="button">❓ 福隆考題 (E)</button>
    <button class="world-action-btn" id="btn-fish" type="button">🎣 釣魚 (F)</button>
    <button class="world-action-btn" id="btn-surf" type="button">🏄 衝浪 (S)</button>
    <button class="world-action-btn" id="btn-cruise" type="button">🚢 搭郵輪 (C)</button>
    <button class="world-action-btn" id="btn-club" type="button">🪩 夜店 (N)</button>
  `;
  document.body.appendChild(actionBar);

  const toast = document.createElement('div');
  toast.id = 'player-action-toast';
  document.body.appendChild(toast);

  function renderSwatches(containerId, propKey) {
    const container = document.getElementById(containerId);
    colorSwatches.forEach((sw) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch-btn' + (playerConfig[propKey] === sw.hex ? ' active' : '');
      btn.style.backgroundColor = sw.css;
      btn.title = sw.label;
      btn.addEventListener('click', () => {
        playerConfig[propKey] = sw.hex;
        container.querySelectorAll('.color-swatch-btn').forEach((el) => el.classList.remove('active'));
        btn.classList.add('active');
        if (typeof spawnOrUpdatePlayer === 'function' && scene) {
          spawnOrUpdatePlayer(scene, { ...playerConfig });
        }
      });
      container.appendChild(btn);
    });
  }

  renderSwatches('shirt-swatches', 'shirtColor');
  renderSwatches('hair-swatches', 'hairColor');

  document.getElementById('start-adventure-btn').addEventListener('click', () => {
    const nickInput = document.getElementById('player-nickname-input');
    playerConfig.nickname = (nickInput.value || '').trim() || '福隆旅人';
    playerConfig.hasHat = document.getElementById('opt-hat').checked;
    playerConfig.hasBackpack = document.getElementById('opt-backpack').checked;
    playerConfig.hasPet = document.getElementById('opt-pet').checked;
    playerConfig.hasFishingRod = document.getElementById('opt-rod').checked;

    if (typeof spawnOrUpdatePlayer === 'function' && scene) {
      spawnOrUpdatePlayer(scene, { ...playerConfig });
    }

    updateStampProgressUI();
    gameStarted = true;
    overlay.style.display = 'none';
    showActionToast(`歡迎 ${playerConfig.nickname}！找 5 個橘色集章圈挑戰福隆知識題吧～`);
  });

  document.getElementById('btn-quiz').addEventListener('click', triggerNearbyQuiz);

  document.getElementById('btn-fish').addEventListener('click', () => {
    if (!gameStarted || typeof togglePlayerFishing !== 'function') return;
    showActionToast(togglePlayerFishing().message);
  });

  document.getElementById('btn-surf').addEventListener('click', () => {
    if (!gameStarted || typeof togglePlayerSurfing !== 'function') return;
    showActionToast(togglePlayerSurfing().message);
  });

  document.getElementById('btn-cruise').addEventListener('click', () => {
    if (!gameStarted || typeof togglePlayerCruise !== 'function') return;
    showActionToast(togglePlayerCruise().message);
  });

  document.getElementById('btn-club').addEventListener('click', () => {
    if (!gameStarted || typeof togglePlayerNightclub !== 'function') return;
    showActionToast(togglePlayerNightclub().message);
  });

  updateStampProgressUI();
}

// 初始化 Three.js 場景、攝影機、燈光、控制事件與福隆場景
function init() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xB3E5FC);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);
  updateCameraPosition();

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  raycaster = new THREE.Raycaster();
  pointerNDC = new THREE.Vector2();

  const hemiLight = new THREE.HemisphereLight(0xFFFFFF, 0x81D4FA, 0.85);
  hemiLight.position.set(0, 50, 0);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xFFFDE7, 1.15);
  dirLight.position.set(22, 34, 24);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 5;
  dirLight.shadow.camera.far = 110;
  const d = 28;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  if (typeof buildFulongScene === 'function') {
    buildFulongScene(scene);
  }

  createPlayerSetupModal();
  setupEvents();
  animate();
}

// 依目前球座標更新攝影機位置與注視點
function updateCameraPosition() {
  const clampedPitch = Math.max(0.15, Math.min(Math.PI / 2 - 0.05, pitch));
  const x = target.x + radius * Math.cos(clampedPitch) * Math.sin(yaw);
  const y = target.y + radius * Math.sin(clampedPitch);
  const z = target.z + radius * Math.cos(clampedPitch) * Math.cos(yaw);
  camera.position.set(x, y, z);
  camera.lookAt(target);
}

// 透過射線投射取得滑鼠點擊座標，若點到集章點則直接開啟考題，否則移動玩家
function handleCanvasClickMove(clientX, clientY) {
  if (!gameStarted || typeof setPlayerMoveTarget !== 'function') return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointerNDC, camera);

  // 先檢查是否點到 5 個集章點任一模型
  if (Array.isArray(stampStations) && stampStations.length > 0) {
    const stationGroups = stampStations.map((st) => st.group);
    const hits = raycaster.intersectObjects(stationGroups, true);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const matched = stampStations.find((st) => {
        let cur = hitObj;
        while (cur) {
          if (cur === st.group) return true;
          cur = cur.parent;
        }
        return false;
      });
      if (matched) {
        openQuizModal(matched);
        return;
      }
    }
  }

  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
    if (typeof isPointOnLandOrBridge === 'function' && isPointOnLandOrBridge(hitPoint.x, hitPoint.z)) {
      setPlayerMoveTarget(hitPoint.x, hitPoint.z);
      return;
    }
  }

  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.55);
  if (raycaster.ray.intersectPlane(waterPlane, hitPoint)) {
    setPlayerMoveTarget(hitPoint.x, hitPoint.z);
  }
}

// 註冊滑鼠旋轉／點擊移動、滾輪縮放、快捷鍵與視窗尺寸變更事件
function setupEvents() {
  renderer.domElement.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      isDragging = true;
      dragDistance = 0;
      prevMouseX = e.clientX;
      prevMouseY = e.clientY;
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - prevMouseX;
    const dy = e.clientY - prevMouseY;
    dragDistance += Math.hypot(dx, dy);
    prevMouseX = e.clientX;
    prevMouseY = e.clientY;

    yaw -= dx * 0.006;
    pitch += dy * 0.006;
    updateCameraPosition();
  });

  window.addEventListener('mouseup', (e) => {
    if (!isDragging) return;
    const movedPixels = dragDistance;
    isDragging = false;

    if (e.button === 0 && movedPixels < 6) {
      handleCanvasClickMove(e.clientX, e.clientY);
    }
  });

  renderer.domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      radius += e.deltaY * 0.015;
      radius = Math.max(8, Math.min(85, radius));
      updateCameraPosition();
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (!gameStarted) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

    const key = e.key.toLowerCase();
    if (key === 'e') {
      triggerNearbyQuiz();
    } else if (key === 'f' && typeof togglePlayerFishing === 'function') {
      showActionToast(togglePlayerFishing().message);
    } else if (key === 's' && typeof togglePlayerSurfing === 'function') {
      showActionToast(togglePlayerSurfing().message);
    } else if (key === 'c' && typeof togglePlayerCruise === 'function') {
      showActionToast(togglePlayerCruise().message);
    } else if (key === 'n' && typeof togglePlayerNightclub === 'function') {
      showActionToast(togglePlayerNightclub().message);
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

// 主動畫迴圈
function animate() {
  requestAnimationFrame(animate);

  if (typeof updateTravelers === 'function') {
    updateTravelers();
  }

  renderer.render(scene, camera);
}

init();