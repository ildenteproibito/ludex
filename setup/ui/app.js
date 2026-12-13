const bridge = window.chrome && window.chrome.webview;
const $ = (id) => document.getElementById(id);

const state = {
  mode: 'install',
  screen: 'welcome',
  dir: '',
  installedVersion: null,
  running: false,
  busy: false,
  version: null,
  size: 0,
  doneDir: '',
  removed: false,
  error: false,
  phase: ""
};

const PHASES = {
  prepare: ['Preparing', 'Reading the latest release'],
  download: ['Download', 'Downloading Ludex'],
  verify: ['Check', 'Checking the file signature'],
  extract: ['Unpack', 'Copying the app files'],
  finalize: ['Finish', 'Creating shortcuts'],
  remove: ['Remove', 'Removing Ludex'],
  done: ['Ready', 'All done']
};

function send(message) {
  if (bridge) bridge.postMessage(message);
}

/* ---------- window chrome ---------- */

$('minBtn').addEventListener('click', () => send({ action: 'minimize' }));
$('closeBtn').addEventListener('click', () => send({ action: 'close' }));

$('bar').addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  if (event.target.closest('.winctl')) return;
  send({ action: 'drag' });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !$('nextBtn').hidden && !$('nextBtn').disabled) {
    event.preventDefault();
    $('nextBtn').click();
  }
  if (event.key === 'Escape') send({ action: 'close' });
});

/* ---------- screen machine ---------- */

function show(screen) {
  state.screen = screen;
  document.querySelectorAll('.step').forEach((section) => {
    section.classList.toggle('is-active', section.dataset.screen === screen);
  });
  paintSteps();
  paintFooter();
}

const ORDER = ['welcome', 'options', 'progress', 'done'];

function paintSteps() {
  const active = ORDER.indexOf(state.screen);
  document.querySelectorAll('.step-item').forEach((item, index) => {
    item.classList.toggle('is-active', index === active);
    item.classList.toggle('is-done', index < active);
  });
  $('steps').hidden = state.mode === 'uninstall';
}

function paintFooter() {
  const next = $('nextBtn');
  const back = $('backBtn');
  const cancel = $('cancelBtn');

  if (state.mode === 'uninstall') {
    next.textContent = 'Uninstall';
    next.hidden = state.removed;
    next.disabled = state.busy;
    back.hidden = true;
    cancel.textContent = 'Cancel';
    cancel.hidden = state.removed;
    $('footNote').textContent = 'Ludex stays in your downloads if you change your mind.';
    return;
  }

  if (state.screen === 'welcome') {
    next.textContent = 'Continue';
    next.hidden = false;
    next.disabled = false;
    back.hidden = true;
    cancel.hidden = true;
  } else if (state.screen === 'options') {
    next.textContent = 'Install Ludex';
    next.hidden = false;
    next.disabled = false;
    back.hidden = false;
    cancel.hidden = true;
  } else if (state.screen === 'progress') {
    next.hidden = true;
    back.hidden = true;
    cancel.hidden = false;
    cancel.textContent = state.error ? 'Close' : 'Cancel';
  } else if (state.screen === 'done') {
    next.textContent = 'Launch Ludex';
    next.hidden = false;
    next.disabled = false;
    back.hidden = true;
    cancel.hidden = false;
    cancel.textContent = 'Close';
  }

  $('footNote').textContent = state.screen === 'done'
    ? 'Remove Ludex with unins.exe in its folder, or from the Windows settings.'
    : 'MIT licensed. No account, no ads.';
}

function render() {
  show(state.screen);
}

/* ---------- actions ---------- */

$('nextBtn').addEventListener('click', () => {
  if (state.mode === 'uninstall') {
    startUninstall();
    return;
  }
  if (state.screen === 'welcome') show('options');
  else if (state.screen === 'options') startInstall();
  else if (state.screen === 'done') {
    send({ action: 'launch' });
    send({ action: 'close' });
  }
});

$('backBtn').addEventListener('click', () => {
  if (state.screen === 'options') show('welcome');
});

$('cancelBtn').addEventListener('click', () => {
  if (state.screen === 'progress' && !state.error) {
    send({ action: 'cancel' });
    return;
  }
  if (state.screen === 'done' || state.removed) send({ action: 'close' });
  else send({ action: 'close' });
});

$('browseBtn').addEventListener('click', () => send({ action: 'browse' }));
$('dirInput').addEventListener('change', () => {
  state.dir = $('dirInput').value.trim();
});

document.querySelectorAll('.step .card--open').forEach((card) => {
  card.addEventListener('click', () => send({ action: 'openFolder', path: state.dir }));
});

/* ---------- install ---------- */

function startInstall() {
  state.error = false;
  state.phase = "";
  $('errorNote').hidden = true;
  $('logList').innerHTML = '';
  resetStages();
  resetStages();
  setProgress(0, 'Preparing', 'Reading the latest release');
  show('progress');
  send({
    action: 'install',
    dir: $('dirInput').value.trim() || state.dir,
    desktop: $('optDesktop').checked,
    startMenu: $('optStartMenu').checked,
    autoStart: $('optAutoStart').checked
  });
}

function startUninstall() {
  state.error = false;
  $('errorNote').hidden = true;
  $('logList').innerHTML = '';
  send({ action: 'uninstall', data: $('optData').checked });
}

const STAGES = ['download', 'verify', 'extract', 'finalize'];

function paintStage(phase, percent) {
  const index = STAGES.indexOf(phase);
  document.querySelectorAll('.stage').forEach((item) => {
    const own = STAGES.indexOf(item.dataset.stage);
    item.classList.toggle('is-done', percent >= 100 && index >= own ? true : index > own);
    item.classList.toggle('is-active', index === own && percent < 100);
  });
}

function resetStages() {
  document.querySelectorAll('.stage').forEach((item, position) => {
    item.classList.toggle('is-active', position === 0);
    item.classList.remove('is-done');
  });
  $('pct').textContent = '0%';
  $('speed').textContent = 'Starting';
  $('barFill').style.width = '0%';
}

function setProgress(percent, title, detail) {
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  $('pct').textContent = value + '%';
  $('barFill').style.width = value + '%';
  if (title) $('phaseTitle').textContent = title;
  if (detail) $('phaseDetail').textContent = detail;
}

function pushLog(text) {
  const list = $('logList');
  const last = list.lastElementChild;
  if (last && last.dataset.text === text) return;
  const line = document.createElement('li');
  line.dataset.text = text;
  line.textContent = text;
  list.appendChild(line);
  while (list.children.length > 6) list.removeChild(list.firstElementChild);
}

/* ---------- messages ---------- */

if (bridge) bridge.addEventListener('message', (event) => handle(event.data));
else document.body.insertAdjacentHTML('beforeend',
  '<p style="padding:16px;color:#ff7a7a">This window needs the WebView2 bridge.</p>');
send({ action: 'ready' });

function handle(message) {
  if (!message || !message.type) return;

  if (message.type === 'state') {
    state.mode = message.mode;
    state.dir = message.dir || message.defaultDir || '';
    state.installedVersion = message.installedVersion || null;
    state.running = !!message.running;
    $('dirInput').value = state.dir;
    $('optsNotice') && ($('optionsNotice').hidden = !state.running);
    $('cardDir').textContent = state.dir;
    $('existingNote').hidden = !state.installedVersion;
    $('modeTag').textContent = state.mode === 'uninstall' ? 'Uninstall' : 'Setup';
    if (state.mode === 'uninstall') {
      $('unVersion').textContent = state.installedVersion || 'Unknown';
      $('unDir').textContent = message.installedDir || message.defaultDir || '—';
      show('uninstall');
    } else {
      render();
    }
    return;
  }

  if (message.type === 'dir') {
    state.dir = message.dir;
    $('dirInput').value = message.dir;
    $('cardDir').textContent = message.dir;
    return;
  }

  if (message.type === 'manifest') {
    state.version = message.version;
    state.size = message.size || 0;
    $('cardVersion').textContent = 'v' + message.version;
    if (message.size) {
      $('cardSize').textContent = (message.size / 1048576).toFixed(1) + ' MB download';
    }
    return;
  }

  if (message.type === 'manifestError') {
    $('cardVersion').textContent = 'Offline';
    $('cardSize').textContent = 'Check your connection';
    return;
  }

  if (message.type === 'busy') {
    state.busy = !!message.value;
    paintFooter();
    return;
  }

  if (message.type === 'appRunning') {
    pushLog('Ludex was open: closed it to replace the files');
    return;
  }

  if (message.type === 'progress') {
    const labels = PHASES[message.phase] || ['Working', message.phase];
    $('phaseLabel').textContent = labels[0];
    if (state.screen !== 'progress') show('progress');
    if (state.phase !== message.phase) {
      state.phase = message.phase;
      $('phaseTitle').textContent = labels[1];
      pushLog(labels[1]);
    }
    setProgress(message.percent, null, message.detail);
    paintStage(message.phase, message.percent);
    if (typeof message.speed === 'number' && message.speed > 0) {
      $('speed').textContent = (message.speed / 1048576).toFixed(1) + ' MB/s';
    } else if (message.phase === 'download') {
      $('speed').textContent = 'Downloading';
    } else if (message.phase === 'verify') {
      $('speed').textContent = 'Checking the file';
    } else if (message.phase === 'extract') {
      $('speed').textContent = 'Writing files';
    } else if (message.phase === 'finalize') {
      $('speed').textContent = 'Almost done';
    }
    return;
  }

  if (message.type === 'finished') {
    state.doneDir = message.dir;
    $('doneEyebrow').textContent = 'Installed';
    $('doneTitle').textContent = 'Ludex is ready';
    $('doneDetail').textContent = 'Start it from the desktop shortcut or from the Start menu.';
    $('doneVersion').textContent = 'v' + message.version;
    $('doneDir').textContent = message.dir;
    $('testNote').hidden = !message.testMode;
    setProgress(100, 'Ready', 'Installed');
    paintStage('finalize', 100);
    show('done');
    return;
  }

  if (message.type === 'removed') {
    state.removed = true;
    $('doneEyebrow').textContent = 'Removed';
    $('doneTitle').textContent = 'Ludex is removed';
    $('doneDetail').textContent = 'The program and the shortcuts are gone.';
    $('doneVersion').textContent = '—';
    $('doneDir').textContent = '—';
    $('testNote').hidden = true;
    setProgress(100, 'Ready', 'Removed');
    show('done');
    return;
  }

  if (message.type === 'cancelled') {
    pushLog('Cancelled');
    state.error = true;
    $('errorNote').textContent = 'The installation was cancelled. You can start again.';
    $('errorNote').hidden = false;
    $('phaseTitle').textContent = 'Nothing was changed';
    $('phaseDetail').textContent = 'Press Close and run the setup again.';
    paintFooter();
    return;
  }

  if (message.type === 'error') {
    state.error = true;
    $('errorNote').textContent = message.message || 'Something went wrong.';
    $('errorNote').hidden = false;
    $('phaseTitle').textContent = 'Setup stopped';
    $('phaseDetail').textContent = 'Read the message below and try again.';
    pushLog(message.message || 'Error');
    const last = $('logList').lastElementChild;
    if (last) last.classList.add('is-error');
    paintFooter();
    return;
  }
}
