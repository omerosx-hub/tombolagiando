const host = ["https://www", "gstatic", "com"].join(".");
const base = host + "/firebasejs/11.0.1/";
const { initializeApp } = await import(base + "firebase-app.js");
const { getDatabase, ref, set, update, onValue, onDisconnect } = await import(base + "firebase-database.js");

const firebaseConfig = {
  apiKey: "AIzaSyBi5VF3m3B0kV4y8B1PEDzQiRxHZYJvCFE",
  authDomain: ["tombola-giando", "firebaseapp", "com"].join("."),
  databaseURL: "https://" + ["tombola-giando-default-rtdb", "europe-west1", "firebasedatabase", "app"].join("."),
  projectId: "tombola-giando",
  storageBucket: "tombola-giando.firebasestorage.app",
  messagingSenderId: "719954845082",
  appId: "1:719954845082:web:0ce419a5f1a8f2cb6aee23"
};

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let roomCode = "";
let drawnNumbers = [];
let playerCards = [];

// --- CONTROLLO IN TEMPO REALE SE IL TABELLONE È GIÀ PRESO ---
const roomInput = document.getElementById('room-code');
let currentWatchedRoom = "";

function watchHostStatus() {
    const code = roomInput.value.trim().toUpperCase();
    if (!code || code === currentWatchedRoom) return;
    currentWatchedRoom = code;

    onValue(ref(db, 'rooms/' + code + '/hostActive'), (snapshot) => {
        const isTaken = snapshot.val() === true;
        const hostBtn = document.getElementById('host-btn');
        const msg = document.getElementById('host-taken-msg');
        
        if (isTaken) {
            hostBtn.disabled = true;
            hostBtn.innerText = "Tabellone gi\u00E0 occupato";
            msg.classList.remove('hidden');
        } else {
            hostBtn.disabled = false;
            hostBtn.innerText = "Sono il Tabellone (Banco)";
            msg.classList.add('hidden');
        }
    });
}

roomInput.addEventListener('input', watchHostStatus);
watchHostStatus();

// --- SINTESI VOCALE ---
function speakNumber(num, isPlayer = false) {
    const toggleId = isPlayer ? 'player-voice-enabled' : 'voice-enabled';
    const toggle = document.getElementById(toggleId);
    if (!toggle || !toggle.checked) return;
    
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(num.toString());
        utterance.lang = 'it-IT';
        utterance.rate = 0.95;
        window.speechSynthesis.speak(utterance);
    }
}

// --- LOGICA TABELLONE (HOST) ---
window.startHost = function() {
    roomCode = roomInput.value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    const hostRef = ref(db, 'rooms/' + roomCode + '/hostActive');
    set(hostRef, true);
    onDisconnect(hostRef).set(false);

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('host-screen').classList.remove('hidden');

    createBoardUI();

    onValue(ref(db, 'rooms/' + roomCode), (snapshot) => {
        const data = snapshot.val() || {};
        drawnNumbers = data.drawn || [];
        const lastNum = data.last || '-';
        
        document.getElementById('host-last-num').innerText = lastNum;
        updateBoardUI();
    });
};

window.releaseHost = function() {
    update(ref(db, 'rooms/' + roomCode), { hostActive: false });
    location.reload();
};

function createBoardUI() {
    const board = document.getElementById('board');
    board.innerHTML = '';
    for (let i = 1; i <= 90; i++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.id = 'cell-' + i;
        cell.innerText = i;
        board.appendChild(cell);
    }
}

function updateBoardUI() {
    for (let i = 1; i <= 90; i++) {
        const cell = document.getElementById('cell-' + i);
        if (cell) {
            if (drawnNumbers.includes(i)) {
                cell.classList.add('drawn');
            } else {
                cell.classList.remove('drawn');
            }
        }
    }
}

window.drawNumber = function() {
    if (drawnNumbers.length >= 90) return alert("Tutti i numeri sono stati estratti!");

    let available = [];
    for (let i = 1; i <= 90; i++) {
        if (!drawnNumbers.includes(i)) available.push(i);
    }

    const randomIndex = Math.floor(Math.random() * available.length);
    const newNum = available[randomIndex];
    drawnNumbers.push(newNum);

    update(ref(db, 'rooms/' + roomCode), {
        drawn: drawnNumbers,
        last: newNum,
        hostActive: true
    });

    speakNumber(newNum, false);
};

window.resetGame = function() {
    if (confirm("Vuoi davvero azzerare il tabellone e iniziare una nuova partita?")) {
        set(ref(db, 'rooms/' + roomCode), {
            drawn: [],
            last: '-',
            hostActive: true
        });
    }
};

// --- LOGICA GIOCATORE (CARTELLE MULTIPLE) ---
window.startPlayer = function() {
    roomCode = roomInput.value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('player-screen').classList.remove('hidden');
    document.getElementById('display-room').innerText = roomCode;

    window.generateAllCards();

    let previousLast = null;
    onValue(ref(db, 'rooms/' + roomCode), (snapshot) => {
        const data = snapshot.val() || {};
        const drawn = data.drawn || [];
        const lastNum = data.last || '-';
        const changeBtn = document.getElementById('change-cards-btn');

        // Nasconde il tasto "Cambia tutte le Cartelle" se la partita è già iniziata
        if (drawn.length > 0 || lastNum !== '-') {
            changeBtn.classList.add('hidden');
        } else {
            changeBtn.classList.remove('hidden');
        }

        document.getElementById('player-last-num').innerText = lastNum;
        
        if (lastNum !== '-' && lastNum !== previousLast) {
            speakNumber(lastNum, true);
            checkNumberInCards(Number(lastNum));
            previousLast = lastNum;
        }
    });
};

function checkNumberInCards(num) {
    const alertBox = document.getElementById('number-alert');
    let matchingCards = [];

    playerCards.forEach((cardNumbers, index) => {
        if (cardNumbers.includes(num)) {
            matchingCards.push("Cartella #" + (index + 1));
        }
    });

    alertBox.classList.remove('found', 'not-found');
    if (matchingCards.length > 0) {
        alertBox.classList.add('found');
        alertBox.innerText = `Numero ${num} presente in: ${matchingCards.join(', ')}!`;
    } else {
        alertBox.classList.add('not-found');
        alertBox.innerText = `Il numero ${num} non \u00E8 presente nelle tue cartelle.`;
    }
}

window.generateAllCards = function() {
    const count = parseInt(document.getElementById('card-count').value) || 1;
    const container = document.getElementById('player-cards-container');
    container.innerHTML = '';
    playerCards = [];

    for (let i = 0; i < count; i++) {
        const cardNumbers = createSingleCard(container, i + 1);
        playerCards.push(cardNumbers);
    }

    const alertBox = document.getElementById('number-alert');
    alertBox.className = 'alert-box';
    alertBox.innerText = "Cartelle pronte! Attendi il primo numero.";
};

function createSingleCard(container, cardNumber) {
    const wrapper = document.createElement('div');
    wrapper.className = 'single-card-wrapper';

    const title = document.createElement('div');
    title.className = 'card-title';
    title.innerText = `Cartella #${cardNumber}`;
    wrapper.appendChild(title);

    const cardGrid = document.createElement('div');
    cardGrid.className = 'tombola-card';

    let grid = Array.from({ length: 3 }, () => Array(9).fill(0));
    let flatNumbers = [];

    for (let r = 0; r < 3; r++) {
        let cols = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => 0.5 - Math.random()).slice(0, 5);
        cols.forEach(c => {
            let min = c === 0 ? 1 : c * 10;
            let max = c === 8 ? 90 : c * 10 + 9;
            let num;
            do {
                num = Math.floor(Math.random() * (max - min + 1)) + min;
            } while (grid[0][c] === num || grid[1][c] === num || grid[2][c] === num);
            grid[r][c] = num;
            flatNumbers.push(num);
        });
    }

    for (let c = 0; c < 9; c++) {
        let colNums = [grid[0][c], grid[1][c], grid[2][c]].filter(n => n !== 0).sort((a, b) => a - b);
        let idx = 0;
        for (let r = 0; r < 3; r++) {
            if (grid[r][c] !== 0) {
                grid[r][c] = colNums[idx++];
            }
        }
    }

    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
            const cell = document.createElement('div');
            const val = grid[r][c];
            if (val === 0) {
                cell.className = 'card-cell empty';
            } else {
                cell.className = 'card-cell';
                cell.innerText = val;
                cell.onclick = () => cell.classList.toggle('marked');
            }
            cardGrid.appendChild(cell);
        }
    }

    wrapper.appendChild(cardGrid);
    container.appendChild(wrapper);
    return flatNumbers;
}
