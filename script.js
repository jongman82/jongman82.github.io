const video = document.getElementById('video');
const overlay = document.getElementById('overlay');
const scoreEl = document.getElementById('score');
const timeEl = document.getElementById('time');
const smileValueEl = document.getElementById('smileValue');
const messageEl = document.getElementById('message');
const startBtn = document.getElementById('startBtn');
const resetBtn = document.getElementById('resetBtn');

const TOTAL_TIME = 10;
let score = 0;
let isRunning = false;
let stream = null;
let loopId = null;
let modelsLoaded = false;
let startTime = 0;

function resetUI() {
  score = 0;
  scoreEl.textContent = '0';
  smileValueEl.textContent = '0%';
  timeEl.textContent = '10.0s';
  messageEl.textContent = '카메라를 시작해 주세요.';
  messageEl.classList.remove('error');
}

function setMessage(text, isError = false) {
  messageEl.textContent = text;
  messageEl.classList.toggle('error', isError);
}

function handleCameraError(error) {
  const name = error?.name || '';
  const message = error?.message || '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || message.includes('permission')) {
    setMessage('카메라 권한이 거부되었습니다. 브라우저 주소창의 권한 요청을 허용한 뒤 다시 시도해 주세요.', true);
    return;
  }

  if (name === 'NotFoundError') {
    setMessage('사용 가능한 카메라를 찾지 못했습니다. 카메라가 연결되어 있는지 확인해 주세요.', true);
    return;
  }

  if (name === 'NotReadableError') {
    setMessage('카메라가 다른 앱에서 사용 중입니다. 잠시 뒤 다시 시도해 주세요.', true);
    return;
  }

  if (name === 'OverconstrainedError') {
    setMessage('카메라 설정이 맞지 않습니다. 다른 카메라로 다시 시도해 주세요.', true);
    return;
  }

  setMessage('카메라를 시작하지 못했습니다. 브라우저 권한과 연결 상태를 확인해 주세요.', true);
}

function clearOverlay() {
  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);
}

function syncOverlaySize() {
  const width = video.videoWidth || 640;
  const height = video.videoHeight || 480;

  if (!width || !height) return;

  overlay.width = width;
  overlay.height = height;
  overlay.style.width = '100%';
  overlay.style.height = '100%';
}

function drawFaceBox(result) {
  const ctx = overlay.getContext('2d');
  syncOverlaySize();
  const { width, height } = video;
  ctx.clearRect(0, 0, width, height);

  if (!result) return;

  const box = result.detection.box;
  ctx.strokeStyle = '#ff7a00';
  ctx.lineWidth = 3;
  ctx.strokeRect(box.x, box.y, box.width, box.height);

  ctx.beginPath();
  ctx.arc(box.x + box.width / 2, box.y + box.height / 2, Math.min(box.width, box.height) * 0.2, 0, Math.PI * 2);
  ctx.strokeStyle = '#30d158';
  ctx.stroke();
}

async function loadModels() {
  if (modelsLoaded) return;
  messageEl.textContent = '모델을 불러오는 중입니다...';
  await Promise.all([
    faceapi.nets.tinyFaceDetector.load('https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights'),
    faceapi.nets.faceLandmark68Net.load('https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights'),
    faceapi.nets.faceExpressionNet.load('https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights')
  ]);
  modelsLoaded = true;
}

async function startCamera() {
  if (isRunning) return;
  resetUI();
  startBtn.disabled = true;
  setMessage('카메라 접근 권한을 허용해 주세요.');

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('이 브라우저는 카메라를 지원하지 않습니다.');
    }

    if (typeof navigator.permissions?.query === 'function') {
      try {
        const cameraPermission = await navigator.permissions.query({ name: 'camera' });
        if (cameraPermission.state === 'denied') {
          throw Object.assign(new Error('카메라 권한이 거부되었습니다.'), { name: 'NotAllowedError' });
        }
      } catch (permissionError) {
        if (permissionError?.name === 'NotAllowedError') {
          throw permissionError;
        }
      }
    }

    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    video.srcObject = stream;
    video.onloadedmetadata = () => {
      syncOverlaySize();
    };
    await video.play();
    await loadModels();

    isRunning = true;
    startTime = performance.now();
    setMessage('웃는 얼굴을 보여주세요!');
    runDetectionLoop();
  } catch (error) {
    console.error(error);
    handleCameraError(error);
    startBtn.disabled = false;
  }
}

async function runDetectionLoop() {
  if (!isRunning) return;

  const elapsed = (performance.now() - startTime) / 1000;
  const remaining = Math.max(0, TOTAL_TIME - elapsed);
  timeEl.textContent = `${remaining.toFixed(1)}s`;

  if (remaining <= 0) {
    finishRound();
    return;
  }

  if (video.readyState >= 2) {
    const detection = await faceapi
      .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceExpressions();

    if (detection) {
      const smile = detection.expressions?.happy ?? 0;
      const intensity = Math.min(100, Math.round(smile * 100));
      smileValueEl.textContent = `${intensity}%`;
      score += smile * 12;
      scoreEl.textContent = Math.round(score).toString();
      drawFaceBox(detection);
      messageEl.textContent = smile > 0.5 ? '좋아요! 더 크게 웃어보세요!' : '조금 더 웃어보세요.';
    } else {
      smileValueEl.textContent = '0%';
      clearOverlay();
      messageEl.textContent = '얼굴을 카메라에 보여주세요.';
    }
  }

  loopId = window.setTimeout(runDetectionLoop, 120);
}

function finishRound() {
  isRunning = false;
  startBtn.disabled = false;
  clearOverlay();
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  if (loopId) {
    window.clearTimeout(loopId);
    loopId = null;
  }
  const finalScore = Math.round(score);
  messageEl.textContent = `시간 종료! 최종 점수는 ${finalScore}점입니다.`;
}

function resetRound() {
  if (loopId) {
    window.clearTimeout(loopId);
    loopId = null;
  }
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  clearOverlay();
  resetUI();
  isRunning = false;
  startBtn.disabled = false;
}

startBtn.addEventListener('click', startCamera);
resetBtn.addEventListener('click', resetRound);
window.addEventListener('beforeunload', () => {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
  }
});
resetUI();
