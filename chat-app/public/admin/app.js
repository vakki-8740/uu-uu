const firebaseConfig = {
  apiKey: "AIzaSyBNzgygZVvV1QuOcPIXgfSCmP3D0xs37LU",
  authDomain: "chat-data-3233b.firebaseapp.com",
  projectId: "chat-data-3233b",
  storageBucket: "chat-data-3233b.firebasestorage.app",
  messagingSenderId: "781730752698",
  appId: "1:781730752698:web:0df5196d94f9c2d9367a83"
};

const TELEGRAM_BOT_TOKEN = '8853360102:AAERqOXQhrUnjvTHsVMIt_5bnVP1IdAWh6g';
const TELEGRAM_CHANNEL_IMAGES = '-1004295631105';

firebase.initializeApp(firebaseConfig);
const fdb = firebase.firestore();

let selectedUserId = null;
let selectedImage = null;
let users = [];
let unsubscribeUsers = null;
let unsubscribeMsgs = null;

async function uploadImageToTelegram(file) {
  const formData = new FormData();
  formData.append('chat_id', TELEGRAM_CHANNEL_IMAGES);
  formData.append('photo', file);

  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendPhoto`, {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.description);

    const fileId = data.result.photo[data.result.photo.length - 1].file_id;

    const fileRes = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getFile?file_id=${fileId}`);
    const fileData = await fileRes.json();
    if (!fileData.ok) throw new Error(fileData.description);

    return `https://api.telegram.org/file/bot${TELEGRAM_BOT_TOKEN}/${fileData.result.file_path}`;
  } catch (err) {
    console.error('Telegram image upload error:', err.message);
    throw err;
  }
}

// DOM refs
const userListEl = document.getElementById('userList');
const searchInput = document.getElementById('searchInput');
const sectionHeader = document.getElementById('sectionHeader');
const chatMessages = document.getElementById('chatMessages');
const adminChatContainer = document.getElementById('adminChatContainer');
const noChatSelected = document.getElementById('noChatSelected');
const adminTextInput = document.getElementById('adminTextInput');
const adminSendBtn = document.getElementById('adminSendBtn');
const inputBar = document.getElementById('inputBar');
const navTitle = document.getElementById('navTitle');
const navRight = document.getElementById('navRight');
const backBtn = document.getElementById('backBtn');
const userListPanel = document.getElementById('userListPanel');
const chatPanel = document.getElementById('chatPanel');
const navActions = document.getElementById('navActions');
const blockBtn = document.getElementById('blockBtn');
const deleteBtn = document.getElementById('deleteBtn');
const attachBtn = document.getElementById('attachBtn');
const fileInput = document.getElementById('fileInput');
const imagePreview = document.getElementById('imagePreview');
const previewImg = document.getElementById('previewImg');
const removeImg = document.getElementById('removeImg');

// Call refs
const callBtn = document.getElementById('callBtn');
const callOverlay = document.getElementById('callOverlay');
const callAvatar = document.getElementById('callAvatar');
const callName = document.getElementById('callName');
const callStatusText = document.getElementById('callStatusText');
const callTimer = document.getElementById('callTimer');
const callActions = document.getElementById('callActions');
const remoteAudio = document.getElementById('remoteAudio');

// ====================== CALL ======================
const RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let pc = null;
let localStream = null;
let callDocRef = null;
let callUnsub = null;
let callIncomingUnsub = null;
let callTimerInterval = null;
let callStartTime = null;
let callState = 'idle';
let callCandidateUnsubs = [];

function cleanupCall() {
  if (pc) { pc.close(); pc = null; }
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  if (callTimerInterval) {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
  }
  callStartTime = null;
  remoteAudio.srcObject = null;
  callCandidateUnsubs.forEach(u => u());
  callCandidateUnsubs = [];
}

function updateCallTimer() {
  if (!callStartTime) return;
  const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
  const mins = Math.floor(elapsed / 60).toString().padStart(2, '0');
  const secs = (elapsed % 60).toString().padStart(2, '0');
  callTimer.textContent = `${mins}:${secs}`;
}

function showCallUI(state, displayName, avatarColor) {
  callOverlay.classList.add('active');
  callAvatar.textContent = displayName[0];
  callAvatar.style.background = avatarColor;
  callName.textContent = displayName;
  callTimer.style.display = 'none';
  callStatusText.style.display = 'block';

  if (state === 'incoming') {
    callStatusText.textContent = 'Incoming Call...';
    callActions.innerHTML = `
      <button class="call-action-btn reject" id="callRejectBtn">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
      <button class="call-action-btn accept" id="callAcceptBtn">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
        </svg>
      </button>`;
    document.getElementById('callRejectBtn').addEventListener('click', rejectCall);
    document.getElementById('callAcceptBtn').addEventListener('click', acceptCall);
  } else if (state === 'outgoing') {
    callStatusText.textContent = 'Calling...';
    callActions.innerHTML = `
      <button class="call-action-btn end" id="callCancelBtn">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
        </svg>
      </button>`;
    document.getElementById('callCancelBtn').addEventListener('click', endCall);
  } else if (state === 'ongoing') {
    callStatusText.style.display = 'none';
    callTimer.style.display = 'block';
    if (!callStartTime) {
      callStartTime = Date.now();
      updateCallTimer();
      callTimerInterval = setInterval(updateCallTimer, 1000);
    }
    callActions.innerHTML = `
      <button class="call-action-btn end" id="callEndBtn">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
        </svg>
      </button>`;
    document.getElementById('callEndBtn').addEventListener('click', endCall);
  }
}

function hideCallUI() {
  callOverlay.classList.remove('active');
}

// Listen for incoming calls from any user
function subscribeIncomingCalls() {
  if (callIncomingUnsub) callIncomingUnsub();

  callIncomingUnsub = fdb.collection('calls')
    .where('targetId', '==', 'admin')
    .onSnapshot((snap) => {
      snap.forEach((doc) => {
        const data = doc.data();
        if (data.status === 'ringing' && callState === 'idle') {
          callDocRef = fdb.collection('calls').doc(doc.id);
          callState = 'ringing';
          const user = users.find(u => u.userId === parseInt(data.callerId));
          const displayName = user?.name || `User #${data.callerId}`;
          showCallUI('incoming', displayName, '#007AFF');
        }
      });
    });
}

// Listen for call changes for the selected user
function subscribeSelectedUserCall() {
  if (callUnsub) callUnsub();
  if (!selectedUserId) return;

  callDocRef = fdb.collection('calls').doc(`call_${selectedUserId}`);

  callUnsub = callDocRef.onSnapshot(async (doc) => {
    if (!doc.exists) {
      if (callState === 'outgoing' || callState === 'ongoing') {
        cleanupCall(); hideCallUI(); callState = 'idle';
      }
      return;
    }

    const data = doc.data();

    if (data.status === 'ended' || data.status === 'rejected') {
      cleanupCall(); hideCallUI(); callState = 'idle';
      return;
    }

    if (data.status === 'ringing') {
      if (data.callerId === 'admin') {
        callState = 'outgoing';
        const user = users.find(u => u.userId === parseInt(data.targetId));
        const displayName = user?.name || `User #${data.targetId}`;
        showCallUI('outgoing', displayName, getCallAvatarColor(parseInt(data.targetId) || 1));
      }
    }

    if (data.status === 'ongoing') {
      if (data.callerId === 'admin' && data.answer && callState === 'outgoing') {
        await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
        callState = 'ongoing';
        const user = users.find(u => u.userId === parseInt(data.targetId));
        const displayName = user?.name || `User #${data.targetId}`;
        showCallUI('ongoing', displayName, getCallAvatarColor(parseInt(data.targetId) || 1));
        const unsub = callDocRef.collection('answererCandidates').onSnapshot((snap) => {
          snap.forEach(c => { try { pc.addIceCandidate(new RTCIceCandidate(c.data().candidate)); } catch(e) {} });
        });
        callCandidateUnsubs.push(unsub);
      } else if (data.callerId !== 'admin' && callState === 'ringing') {
        callState = 'ongoing';
        const user = users.find(u => u.userId === parseInt(data.callerId));
        const displayName = user?.name || `User #${data.callerId}`;
        showCallUI('ongoing', displayName, getCallAvatarColor(parseInt(data.callerId) || 1));
      } else {
        const targetId = data.callerId === 'admin' ? data.targetId : data.callerId;
        const user = users.find(u => u.userId === parseInt(targetId));
        const displayName = user?.name || `User #${targetId}`;
        showCallUI('ongoing', displayName, getCallAvatarColor(parseInt(targetId) || 1));
      }
    }
  });
}

function getCallAvatarColor(id) {
  const colors = ['#007AFF', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#5AC8FA', '#FF2D55', '#5856D6'];
  return colors[((parseInt(id) || 1) - 1) % colors.length];
}

async function startCallToUser() {
  if (!selectedUserId || callState !== 'idle') return;

  const user = users.find(u => u.userId === selectedUserId);
  const displayName = user?.name || `User #${selectedUserId}`;

  try {
    callState = 'outgoing';
    showCallUI('outgoing', displayName, getCallAvatarColor(selectedUserId));

    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    pc = new RTCPeerConnection(RTC_CONFIG);
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.onicecandidate = async (event) => {
      if (event.candidate && callDocRef) {
        try { await callDocRef.collection('callerCandidates').add({ candidate: event.candidate.toJSON() }); } catch(e) {}
      }
    };

    pc.ontrack = (event) => { remoteAudio.srcObject = event.streams[0]; };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    callDocRef = fdb.collection('calls').doc(`call_${selectedUserId}`);
    await callDocRef.set({
      callerId: 'admin',
      targetId: selectedUserId,
      type: 'voice',
      status: 'ringing',
      offer: { type: offer.type, sdp: offer.sdp },
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    subscribeSelectedUserCall();
  } catch (err) {
    console.error('Start call failed:', err);
    cleanupCall(); hideCallUI(); callState = 'idle';
  }
}

async function acceptCall() {
  if (callState !== 'ringing' || !callDocRef) return;

  try {
    callState = 'ongoing';

    const doc = await callDocRef.get();
    if (!doc.exists) return;
    const data = doc.data();
    if (!data.offer) return;

    localStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    pc = new RTCPeerConnection(RTC_CONFIG);
    localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

    pc.onicecandidate = async (event) => {
      if (event.candidate && callDocRef) {
        try { await callDocRef.collection('answererCandidates').add({ candidate: event.candidate.toJSON() }); } catch(e) {}
      }
    };

    pc.ontrack = (event) => { remoteAudio.srcObject = event.streams[0]; };

    await pc.setRemoteDescription(new RTCSessionDescription(data.offer));

    const unsub = callDocRef.collection('callerCandidates').onSnapshot((snap) => {
      snap.forEach(c => { try { pc.addIceCandidate(new RTCIceCandidate(c.data().candidate)); } catch(e) {} });
    });
    callCandidateUnsubs.push(unsub);

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    await callDocRef.update({
      answer: { type: answer.type, sdp: answer.sdp },
      status: 'ongoing'
    });

    const callerId = parseInt(data.callerId);
    const user = users.find(u => u.userId === callerId);
    const displayName = user?.name || `User #${callerId}`;
    showCallUI('ongoing', displayName, getCallAvatarColor(callerId));
  } catch (err) {
    console.error('Accept call failed:', err);
    cleanupCall(); hideCallUI(); callState = 'idle';
  }
}

async function endCall() {
  if (callDocRef && (callState === 'outgoing' || callState === 'ongoing')) {
    try { await callDocRef.update({ status: 'ended' }); } catch(e) {}
  }
  cleanupCall(); hideCallUI(); callState = 'idle';
}

async function rejectCall() {
  if (callDocRef && callState === 'ringing') {
    try { await callDocRef.update({ status: 'rejected' }); } catch(e) {}
  }
  hideCallUI(); callState = 'idle';
}

callBtn.addEventListener('click', () => {
  if (!selectedUserId) return;
  if (callState !== 'idle') { endCall(); return; }
  startCallToUser();
});

// ====================== SUBSCRIBE USERS ======================
function subscribeUsers() {
  if (unsubscribeUsers) unsubscribeUsers();

  unsubscribeUsers = fdb.collection('users')
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      users = [];
      snapshot.forEach((doc) => {
        users.push({ id: doc.id, ...doc.data() });
      });
      renderUserList(searchInput.value);
      if (selectedUserId) updateBlockBtn(selectedUserId);
    }, (err) => {
      console.error('Users error:', err);
    });
}

function renderUserList(filter = '') {
  userListEl.innerHTML = '';

  const filtered = users.filter(u => {
    if (!filter) return true;
    const q = filter.toLowerCase();
    return `#${u.userId}`.includes(q) || `user ${u.userId}`.includes(q) || (u.blocked && 'blocked'.includes(q));
  });

  if (filtered.length === 0) {
    userListEl.innerHTML = `
      <div class="no-users">
        <div class="icon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--ios-dark-gray)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
            <circle cx="12" cy="7" r="4"/>
          </svg>
        </div>
        <p>No users found</p>
      </div>
    `;
    sectionHeader.textContent = 'No Results';
    return;
  }

  sectionHeader.textContent = `All Users (${filtered.length})`;

  filtered.forEach((u) => {
    const item = document.createElement('div');
    item.className = `user-item${u.blocked ? ' blocked' : ''}`;
    item.dataset.userId = u.userId;

    const displayName = u.name || `User #${u.userId}`;
    const userGameUid = u.gameUid || '';
    const lastMsg = u.lastMessage || 'No messages yet';
    const lastActive = u.lastMessageAt ? formatTimeAgo(u.lastMessageAt.toDate()) : '';
    const isOnline = u.online === true;
    const isNew = !u.hasSentMessage;
    const isBlocked = u.blocked === true;

    item.innerHTML = `
      <div class="user-avatar" style="background: ${getAvatarColor(u.userId)}">
        ${u.userId}
        <span class="online-indicator ${isOnline ? 'online' : 'offline'}"></span>
      </div>
      <div class="user-info">
        <div class="user-name">
          ${displayName}
          ${isNew ? '<span class="badge new">NEW</span>' : ''}
          ${isBlocked ? '<span class="badge blocked">BLOCKED</span>' : ''}
        </div>
        ${userGameUid ? `<div class="user-email">UID: ${userGameUid}</div>` : ''}
        <div class="user-preview">${lastMsg}</div>
      </div>
      <div class="user-time">${lastActive}</div>
    `;

    item.addEventListener('click', () => selectUser(u.userId));
    userListEl.appendChild(item);
  });
}

function getAvatarColor(id) {
  const colors = ['#007AFF', '#34C759', '#FF9500', '#FF3B30', '#AF52DE', '#5AC8FA', '#FF2D55', '#5856D6'];
  return colors[(id - 1) % colors.length];
}

function formatTimeAgo(date) {
  try {
    if (!date || !(date instanceof Date)) return '';
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getMonth()]} ${date.getDate()}`;
  } catch {
    return '';
  }
}

// ====================== SELECT USER ======================
async function selectUser(userId) {
  selectedUserId = userId;

  const user = users.find(u => u.userId === userId);
  const displayName = user?.name || `User #${userId}`;
  const userGameUid = user?.gameUid || '';

  noChatSelected.style.display = 'none';
  adminChatContainer.style.display = 'flex';
  adminChatContainer.style.flexDirection = 'column';
  adminChatContainer.style.gap = '6px';
  inputBar.style.display = 'block';
  navTitle.textContent = displayName;
  navRight.textContent = userGameUid || `#${userId}`;
  navActions.style.display = 'flex';
  updateBlockBtn(userId);

  userListPanel.classList.add('hidden');
  chatPanel.classList.add('show');
  backBtn.classList.add('show');

  document.querySelectorAll('.user-item').forEach(el => {
    el.style.background = parseInt(el.dataset.userId) === userId ? 'rgba(0, 122, 255, 0.08)' : '';
  });

  subscribeMessages(userId);
  subscribeSelectedUserCall();
  adminTextInput.focus();
}

function updateBlockBtn(userId) {
  const user = users.find(u => u.userId === userId);
  if (user?.blocked) {
    blockBtn.textContent = 'Unblock';
    blockBtn.classList.remove('danger');
  } else {
    blockBtn.textContent = 'Block';
    blockBtn.classList.add('danger');
  }
}

// ====================== SUBSCRIBE MESSAGES ======================
function subscribeMessages(userId) {
  if (unsubscribeMsgs) unsubscribeMsgs();

  adminChatContainer.innerHTML = '<div class="chat-empty">Loading messages...</div>';
  let msgIds = new Set();

  unsubscribeMsgs = fdb.collection('messages')
    .where('userId', '==', userId)
    .orderBy('createdAt', 'asc')
    .onSnapshot((snapshot) => {
      adminChatContainer.innerHTML = '';
      let hasMsgs = false;

      snapshot.forEach((doc) => {
        hasMsgs = true;
        const isNew = !msgIds.has(doc.id);
        addMessageToUI({ id: doc.id, ...doc.data() }, isNew);
        msgIds.add(doc.id);
      });

      if (!hasMsgs) {
        adminChatContainer.innerHTML = '<div class="chat-empty">No messages yet. Send a welcome message!</div>';
      }

      scrollChatToBottom();
    }, (err) => {
      console.error('Messages error:', err);
      adminChatContainer.innerHTML = '<div class="chat-empty">Error loading messages</div>';
    });
}

function addMessageToUI(msg, animate = true) {
  const div = document.createElement('div');
  div.className = `message ${msg.isAdmin ? 'admin' : 'user'}`;
  if (animate) div.classList.add('animate-in');

  let content = '';
  if (msg.imageUrl) {
    content += `<img src="${msg.imageUrl}" alt="image" loading="lazy">`;
  }
  if (msg.text) {
    content += msg.text;
  }

  const time = msg.createdAt ? formatTime(msg.createdAt.toDate()) : '';
  div.innerHTML = `${content}<span class="time">${time}</span>`;
  adminChatContainer.appendChild(div);
}

function formatTime(date) {
  try {
    if (!date || !(date instanceof Date)) return '';
    let hours = date.getHours();
    const mins = date.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${mins} ${ampm}`;
  } catch {
    return '';
  }
}

function scrollChatToBottom() {
  requestAnimationFrame(() => {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  });
}

// ====================== ADMIN SEND ======================
async function adminSendMessage() {
  const text = adminTextInput.value.trim();
  if (!text && !selectedImage) return;
  if (!selectedUserId) return;

  adminSendBtn.disabled = true;

  let imageUrl = null;

  if (selectedImage) {
    try {
      imageUrl = await uploadImageToTelegram(selectedImage);
    } catch (err) {
      console.error('Image upload failed:', err);
      adminSendBtn.disabled = false;
      return;
    }
  }

  const msgData = {
    userId: selectedUserId,
    text: text || null,
    imageUrl: imageUrl,
    isAdmin: true,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  try {
    await fdb.collection('messages').add(msgData);

    await fdb.collection('users').doc(selectedUserId.toString()).update({
      lastMessage: text || '[Image]',
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    adminTextInput.value = '';
    selectedImage = null;
    imagePreview.classList.remove('active');
    adminSendBtn.disabled = true;
    autoResizeTextarea();
  } catch (err) {
    console.error('Send failed:', err);
    adminSendBtn.disabled = false;
  }
}

// ====================== BLOCK / DELETE ======================
async function toggleBlockUser() {
  if (!selectedUserId) return;
  const user = users.find(u => u.userId === selectedUserId);
  const isBlocked = user?.blocked === true;

  try {
    await fdb.collection('users').doc(selectedUserId.toString()).update({
      blocked: !isBlocked
    });
  } catch (err) {
    console.error('Block failed:', err);
  }
}

async function deleteUser() {
  if (!selectedUserId) return;
  if (!confirm(`Delete User #${selectedUserId} and all their messages? This cannot be undone.`)) return;

  try {
    const msgsSnap = await fdb.collection('messages')
      .where('userId', '==', selectedUserId)
      .get();

    const batch = fdb.batch();
    msgsSnap.forEach(doc => batch.delete(doc.ref));
    batch.delete(fdb.collection('users').doc(selectedUserId.toString()));
    await batch.commit();

    backBtn.click();
  } catch (err) {
    console.error('Delete failed:', err);
  }
}

// ====================== UI EVENTS ======================
searchInput.addEventListener('input', () => {
  renderUserList(searchInput.value);
});

function updateAdminSendButton() {
  const hasText = adminTextInput.value.trim().length > 0;
  const hasImage = selectedImage !== null;
  adminSendBtn.disabled = !(hasText || hasImage);
}

adminTextInput.addEventListener('input', () => {
  updateAdminSendButton();
  autoResizeTextarea();
});

function autoResizeTextarea() {
  adminTextInput.style.height = 'auto';
  adminTextInput.style.height = Math.min(adminTextInput.scrollHeight, 100) + 'px';
}

adminTextInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    if (adminTextInput.value.trim() || selectedImage) {
      adminSendMessage();
    }
  }
});

adminSendBtn.addEventListener('click', adminSendMessage);

attachBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    alert('Only image files are allowed');
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    alert('Image must be less than 5MB');
    return;
  }

  selectedImage = file;
  const reader = new FileReader();
  reader.onload = (e) => {
    previewImg.src = e.target.result;
    imagePreview.classList.add('active');
    updateAdminSendButton();
  };
  reader.readAsDataURL(file);
  fileInput.value = '';
});

removeImg.addEventListener('click', () => {
  selectedImage = null;
  imagePreview.classList.remove('active');
  updateAdminSendButton();
});

blockBtn.addEventListener('click', toggleBlockUser);
deleteBtn.addEventListener('click', deleteUser);

backBtn.addEventListener('click', () => {
  userListPanel.classList.remove('hidden');
  chatPanel.classList.remove('show');
  backBtn.classList.remove('show');
  navTitle.textContent = 'Users';
  navRight.textContent = '';
  navActions.style.display = 'none';
  selectedUserId = null;
  selectedImage = null;
  imagePreview.classList.remove('active');
  adminTextInput.value = '';
  adminSendBtn.disabled = true;
  autoResizeTextarea();
  if (unsubscribeMsgs) unsubscribeMsgs();
  if (callUnsub) callUnsub();
  if (callState !== 'idle') { cleanupCall(); hideCallUI(); callState = 'idle'; }
});

// ====================== INIT ======================
subscribeUsers();
subscribeIncomingCalls();
