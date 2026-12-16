// 로그인(아이디·비밀번호 회원가입) + 계정별 자산 저장 + 닉네임 순위 (Firebase)
//  - 계정은 JH증권·카 가챠와 같은 Firebase 프로젝트를 써서 같은 아이디로 로그인됨
//  - 이 게임의 자산·보유·산 차는 stockcar/{uid} 에 따로 30초마다 저장 (JH증권 자산과 섞이지 않음)
//  - 순위: 모은 차 대수 → 총 자산 순서, 순위 화면을 켜 두면 30초마다 새로고침
//  - 시세(prices)는 지금처럼 각 기기에서 만들어지고 저장하지 않음
const SYNC_MS = 30_000;
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const cloud = { ready: false, user: null, nick: '', db: null, rankTimer: null, rankAt: 0, rows: [], mode: 'login', pendingNick: '', photo: '' };
// Firebase 는 이메일로 계정을 만들므로, 아이디를 가짜 이메일로 바꿔서 씀 (실제 메일은 안 감)
const ID_DOMAIN = '@jh-stock.app';
const idOf = user => (user.email || '').replace(ID_DOMAIN, '');

const portfolio = () => ({ cash: state.cash, startCash: state.startCash, holdings: state.holdings, orders: state.orders,
  trades: state.trades, realized: state.realized, cars: state.cars });

// 총 자산 = 현금 + 미체결 매수로 묶인 현금 + 주식 평가금액 + 차고 가치 (화면의 총 자산과 같은 계산)
function totalAssets() {
  let value = 0;
  for (const [code, h] of Object.entries(state.holdings)) if (info(code)) value += toKRW(code, last(code)) * h.qty;
  return state.cash + reservedCash() + value + carValue();
}

function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = fail;
    document.head.appendChild(s);
  });
}

async function initCloud() {
  renderAccount();
  if (!window.FIREBASE_CONFIG) return;
  try {
    for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js']) await loadScript(SDK + f);
  } catch { $('acc-msg').textContent = '로그인 기능을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.'; return; }
  firebase.initializeApp(window.FIREBASE_CONFIG);
  cloud.db = firebase.firestore();
  cloud.ready = true;
  firebase.auth().onAuthStateChanged(onUser);
  setInterval(pushCloud, SYNC_MS);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pushCloud(); });
  renderAccount();
}

async function onUser(user) {
  cloud.user = user;
  cloud.nick = ''; cloud.photo = '';
  if (user) {
    try {
      const doc = await userRef().get();
      if (doc.exists && doc.data().data) {
        // 계정에 저장된 자산으로 이어서 (이 기기의 기록 대신)
        const d = doc.data();
        Object.assign(state, { cars: {} }, d.data);
        cloud.nick = d.nick;
        cloud.photo = d.photo || '';
        save(); render(); window.renderCars?.(true);
        msg(`${d.nick}님, 저장된 자산을 불러왔습니다.`);
      } else {
        // 처음 로그인(회원가입 직후): 가입할 때 정한 닉네임으로, 지금 이 기기의 자산을 계정으로 옮김
        // JH증권에서 쓰던 계정이면 그 닉네임·사진을 그대로 씀
        let old = null;
        try { const u = await cloud.db.collection('users').doc(user.uid).get(); if (u.exists) old = u.data(); } catch {}
        cloud.photo = old?.photo || '';
        cloud.nick = cloud.pendingNick || old?.nick || askNick(idOf(user)) || idOf(user).slice(0, 12);
        cloud.pendingNick = '';
        await pushCloud();
        msg(`${cloud.nick}님, 지금 자산을 계정에 저장했습니다.`);
      }
    } catch (e) { $('acc-msg').textContent = '계정 정보를 불러오지 못했습니다: ' + e.message; }
  }
  renderAccount();
  if (state.page === 'rank') refreshRank();
}

function askNick(def = '') {
  for (;;) {
    const n = prompt('순위에 보일 닉네임을 정해 주세요 (2~12자)', (def || '').slice(0, 12));
    if (n === null) return '';
    const t = n.trim();
    if (t.length >= 2 && t.length <= 12) return t;
    alert('닉네임은 2~12자로 정해 주세요.');
  }
}

const COL = 'stockcar';
const userRef = () => cloud.db.collection(COL).doc(cloud.user.uid);

async function pushCloud() {
  if (!cloud.ready || !cloud.user || !cloud.nick) return;
  const total = totalAssets();
  try {
    await userRef().set({
      nick: cloud.nick, photo: cloud.photo || '', total: Math.round(total), ret: Math.round((total / START_CASH - 1) * 10000) / 100,
      count: Object.keys(state.cars).length,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      data: JSON.parse(JSON.stringify(portfolio())), // undefined 값 제거
    });
    return true;
  } catch { return false; }
}

// 우측 상단 버튼: 로그아웃 상태면 "로그인", 로그인 상태면 내 사진·닉네임 → 누르면 내 주식의 내 계정으로
function renderTopLogin() {
  const b = $('top-login');
  b.hidden = !cloud.ready;
  b.classList.toggle('in', !!cloud.user);
  b.innerHTML = cloud.user ? `${avatar(cloud.nick, cloud.photo)}<span>${esc(cloud.nick || '…')}</span>` : '로그인';
}
$('top-login').addEventListener('click', () => {
  if (document.body.classList.contains('detail-open')) history.back(); // 폰에서 종목 상세가 열려 있으면 닫고
  state.page = 'mine'; save(); render(); watchRank();
  $('account').scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (!cloud.user) setTimeout(() => $('acc-id')?.focus({ preventScroll: true }), 300);
});

function renderAccount() {
  renderTopLogin();
  const box = $('account');
  if (!window.FIREBASE_CONFIG) {
    box.innerHTML = '<p class="muted">로그인·순위 기능은 아직 준비 중입니다. 지금은 이 기기에만 저장돼요.</p>';
    return;
  }
  if (!cloud.ready) { box.innerHTML = '<p class="muted">로그인 기능을 불러오는 중…</p><p id="acc-msg" class="muted"></p>'; return; }
  const join = cloud.mode === 'join';
  box.innerHTML = cloud.user
    ? `<div class="acc-row"><span class="acc-who">${avatar(cloud.nick, cloud.photo)}<b>${esc(cloud.nick || '…')}</b> <small class="muted">아이디 ${esc(idOf(cloud.user))}</small></span>
       <span><button id="acc-prof" class="ghost">프로필 설정</button> <button id="acc-out" class="ghost">로그아웃</button></span></div>
       <p id="acc-msg" class="muted">30초마다 자산이 계정에 저장되고 순위에 반영됩니다.</p>`
    : `<p class="muted">${join ? '회원가입하면 지금 이 기기의 자산이 계정으로 옮겨지고 순위에 참여해요.' : '로그인하면 다른 기기에서도 이어서 하고, 순위에 참여할 수 있어요.'}</p>
       <form id="acc-form" class="acc-form">
         <input id="acc-id" placeholder="아이디 (영문·숫자 3~16자)" autocomplete="username" autocapitalize="off" spellcheck="false">
         <input id="acc-pw" type="password" placeholder="비밀번호 (6자 이상)" autocomplete="${join ? 'new-password' : 'current-password'}">
         ${join ? '<input id="acc-pw2" type="password" placeholder="비밀번호 확인" autocomplete="new-password"><input id="acc-name" placeholder="닉네임 (순위에 보임, 2~12자)">' : ''}
         <button class="acc-in">${join ? '회원가입' : '로그인'}</button>
       </form>
       <p class="acc-switch">${join ? '이미 계정이 있나요?' : '처음이신가요?'} <button id="acc-mode" class="link">${join ? '로그인' : '회원가입'}</button></p>
       <p id="acc-msg" class="up"></p>`;
  $('acc-mode')?.addEventListener('click', () => { cloud.mode = join ? 'login' : 'join'; renderAccount(); });
  $('acc-form')?.addEventListener('submit', e => { e.preventDefault(); submitAuth(join); });
  $('acc-out')?.addEventListener('click', async () => { await pushCloud(); firebase.auth().signOut(); });
  $('acc-prof')?.addEventListener('click', openProfile);
}

// 로그인 / 회원가입
const AUTH_ERR = {
  'auth/email-already-in-use': '이미 있는 아이디입니다.',
  'auth/invalid-credential': '아이디 또는 비밀번호가 맞지 않습니다.',
  'auth/wrong-password': '아이디 또는 비밀번호가 맞지 않습니다.',
  'auth/user-not-found': '아이디 또는 비밀번호가 맞지 않습니다.',
  'auth/weak-password': '비밀번호는 6자 이상으로 해 주세요.',
  'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 해 주세요.',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요.',
};
async function submitAuth(join) {
  const id = $('acc-id').value.trim().toLowerCase(), pw = $('acc-pw').value, say = t => ($('acc-msg').textContent = t);
  if (!/^[a-z0-9_]{3,16}$/.test(id)) return say('아이디는 영문 소문자·숫자·_ 3~16자로 해 주세요.');
  if (pw.length < 6) return say('비밀번호는 6자 이상으로 해 주세요.');
  try {
    if (join) {
      const nick = $('acc-name').value.trim();
      if (pw !== $('acc-pw2').value) return say('비밀번호 확인이 맞지 않습니다.');
      if (nick.length < 2 || nick.length > 12) return say('닉네임은 2~12자로 해 주세요.');
      cloud.pendingNick = nick;
      await firebase.auth().createUserWithEmailAndPassword(id + ID_DOMAIN, pw);
    } else {
      await firebase.auth().signInWithEmailAndPassword(id + ID_DOMAIN, pw);
    }
  } catch (e) { cloud.pendingNick = ''; say(AUTH_ERR[e.code] || '실패했습니다: ' + e.message); }
}

// 프로필 사진 (없으면 닉네임 첫 글자)
const avatar = (nick, photo) => photo && /^data:image\/(jpeg|png|webp);base64,/.test(photo)
  ? `<img class="avatar" src="${photo}" alt="">`
  : `<span class="avatar">${esc((nick || '?').slice(0, 1))}</span>`;

// 프로필 설정 창: 닉네임·사진 바꾸기
const PHOTO_PX = 128; // 사진은 128px 정사각형 JPEG 로 줄여서 계정 문서에 같이 저장 (보통 5~10KB)
let prof = null; // 창에서 고치는 중인 값 { photo }
function openProfile() {
  let m = $('pf-modal');
  if (!m) {
    m = document.createElement('div');
    m.id = 'pf-modal'; m.className = 'modal center';
    m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="pf-title">
        <h3 id="pf-title">프로필 설정</h3>
        <div class="pf-photo"><span id="pf-av"></span>
          <span class="pf-photo-btns"><button id="pf-pick" class="ghost">사진 바꾸기</button><button id="pf-del" class="ghost">사진 삭제</button></span>
          <input id="pf-file" type="file" accept="image/*" hidden></div>
        <p class="pf-tip muted">사진을 이 창에 끌어다 놓아도 바뀌어요.</p>
        <label class="mo-label" for="pf-nick">닉네임 (2~12자)</label>
        <input id="pf-nick" class="pf-nick" maxlength="12">
        <p id="pf-err" class="msg up"></p>
        <div class="mo-btns"><button id="pf-cancel" class="cancel">취소</button><button id="pf-ok" class="ok pf-ok">저장</button></div>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener('click', e => { if (e.target === m) closeProfile(); });
    $('pf-cancel').addEventListener('click', closeProfile);
    $('pf-pick').addEventListener('click', () => $('pf-file').click());
    $('pf-del').addEventListener('click', () => { prof.photo = ''; drawProfile(); });
    $('pf-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; usePhoto(f); });
    $('pf-av').addEventListener('click', () => $('pf-file').click());
    // 사진을 창 위로 끌어다 놓아도 바뀜
    const sheet = m.querySelector('.sheet');
    let depth = 0; // 안쪽 요소를 지날 때 dragleave 가 여러 번 와서 깊이로 셈
    const hasFile = e => [...(e.dataTransfer?.types || [])].includes('Files');
    sheet.addEventListener('dragenter', e => { if (!hasFile(e)) return; e.preventDefault(); depth++; sheet.classList.add('drop'); });
    sheet.addEventListener('dragover', e => { if (hasFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    sheet.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; sheet.classList.remove('drop'); } });
    sheet.addEventListener('drop', e => {
      e.preventDefault(); depth = 0; sheet.classList.remove('drop');
      usePhoto([...e.dataTransfer.files].find(f => f.type.startsWith('image/')) || e.dataTransfer.files[0]);
    });
    $('pf-nick').addEventListener('input', drawProfile);
    $('pf-nick').addEventListener('keydown', e => { if (e.key === 'Enter') saveProfile(); });
    $('pf-ok').addEventListener('click', saveProfile);
  }
  prof = { photo: cloud.photo };
  $('pf-nick').value = cloud.nick;
  $('pf-err').textContent = '';
  m.hidden = false;
  drawProfile();
}
async function usePhoto(f) {
  if (!f || !prof) return;
  if (!f.type.startsWith('image/')) { $('pf-err').textContent = '사진 파일만 쓸 수 있습니다.'; return; }
  try { prof.photo = await shrinkPhoto(f); $('pf-err').textContent = ''; drawProfile(); }
  catch { $('pf-err').textContent = '이 사진은 쓸 수 없습니다. 다른 사진을 골라 주세요.'; }
}
function drawProfile() {
  $('pf-av').innerHTML = avatar($('pf-nick').value.trim() || cloud.nick, prof.photo);
  $('pf-del').hidden = !prof.photo;
}
function closeProfile() { $('pf-modal').hidden = true; prof = null; }
async function saveProfile() {
  const n = $('pf-nick').value.trim();
  if (n.length < 2 || n.length > 12) { $('pf-err').textContent = '닉네임은 2~12자로 해 주세요.'; return; }
  const before = { nick: cloud.nick, photo: cloud.photo };
  cloud.nick = n; cloud.photo = prof.photo;
  $('pf-ok').disabled = true;
  const ok = await pushCloud();
  $('pf-ok').disabled = false;
  if (!ok) { Object.assign(cloud, before); $('pf-err').textContent = '저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'; return; }
  closeProfile();
  renderAccount();
  if (state.page === 'rank') renderRank();
  msg('프로필을 바꿨습니다.');
}
// 가운데를 정사각형으로 잘라 PHOTO_PX 크기로 줄임
function shrinkPhoto(file) {
  return new Promise((ok, fail) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = PHOTO_PX;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, PHOTO_PX, PHOTO_PX);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(); };
    img.src = url;
  });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && prof) closeProfile(); });


// 순위 화면
async function refreshRank() {
  if (!cloud.ready) { renderRank(); return; }
  if (cloud.user) await pushCloud(); // 내 최신 자산부터 올리고
  try {
    const snap = await cloud.db.collection(COL).orderBy('count', 'desc').limit(100).get();
    cloud.rows = snap.docs.map(d => ({ uid: d.id, ...d.data() })).sort((a, b) => (b.count || 0) - (a.count || 0) || b.total - a.total);
    cloud.rankAt = Date.now();
  } catch (e) { $('rank-msg').textContent = '순위를 불러오지 못했습니다: ' + e.message; }
  renderRank();
}

function renderRank() {
  const list = $('rank-list');
  if (!window.FIREBASE_CONFIG || !cloud.ready) {
    list.innerHTML = '';
    $('rank-msg').textContent = window.FIREBASE_CONFIG ? '불러오는 중…' : '순위 기능은 아직 준비 중입니다.';
    return;
  }
  if (!cloud.user) { list.innerHTML = ''; $('rank-msg').textContent = '내 주식 화면에서 로그인하면 순위를 볼 수 있어요. (JH증권 아이디로 로그인 가능)'; return; }
  const me = cloud.user.uid;
  list.innerHTML = cloud.rows.map((r, i) => `<li class="${r.uid === me ? 'me' : ''}">
      <span class="rk ${i < 3 ? 'rk-top' : ''}">${i + 1}</span>
      ${avatar(r.nick, r.photo)}<span class="rn">${esc(r.nick)}${r.uid === me ? ' <small>(나)</small>' : ''}</span>
      <span class="rv"><b>🚗 ${r.count || 0}대</b><small class="muted">총 자산 ${shortWon(r.total)}</small></span></li>`).join('');
  $('rank-msg').textContent = cloud.rows.length
    ? `${cloud.rows.length}명 · 30초마다 새로고침 · 마지막 ${new Date(cloud.rankAt).toLocaleTimeString('ko-KR')}`
    : '아직 순위에 아무도 없어요.';
}

// 순위 화면에 들어오면 바로 불러오고, 켜 두는 동안 30초마다
function watchRank() {
  const on = state.page === 'rank';
  if (on && !cloud.rankTimer) { refreshRank(); cloud.rankTimer = setInterval(refreshRank, SYNC_MS); }
  else if (!on && cloud.rankTimer) { clearInterval(cloud.rankTimer); cloud.rankTimer = null; }
}
document.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', watchRank));
$('reset').addEventListener('click', () => setTimeout(pushCloud, 0)); // 초기화하면 계정에도 바로 반영

initCloud();
watchRank();
