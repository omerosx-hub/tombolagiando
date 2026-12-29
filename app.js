const host = ["https://www", "gstatic", "com"].join(".");
const base = host + "/firebasejs/11.0.1/";
const { initializeApp } = await import(base + "firebase-app.js");
const { getDatabase, ref, set, onValue } = await import(base + "firebase-database.js");


// La tua configurazione Firebase
const firebaseConfig = {
  apiKey: "AIzaSyBi5VF3m3B0kV4y8B1PEDzQiRxHZYJvCFE",
  authDomain: "tombola-giando.firebaseapp.com",
  databaseURL: "https://tombola-giando-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "tombola-giando",
  storageBucket: "tombola-giando.firebasestorage.app",
  messagingSenderId: "719954845082",
  appId: "1:719954845082:web:0ce419a5f1a8f2cb6aee23"
};

// Inizializza Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let roomCode = "";
let drawnNumbers = [];

// Sintesi Vocale (Web Speech API)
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
    roomCode = document.getElementById('room-code').value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('host-screen').classList.remove('hidden');

    createBoardUI();

    const roomRef = ref(db, 'rooms/' + roomCode);
    onValue(roomRef, (snapshot) => {
        const data = snapshot.val() || {};
        drawnNumbers = data.drawn || [];
        const lastNum = data.last || '-';
        
        document.getElementById('host-last-num').innerText = lastNum;
        updateBoardUI();
    });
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

    set(ref(db, 'rooms/' + roomCode), {
        drawn: drawnNumbers,
        last: newNum
    });

    speakNumber(newNum, false);
};

window.resetGame = function() {
    if (confirm("Vuoi davvero azzerare il tabellone e iniziare una nuova partita?")) {
        set(ref(db, 'rooms/' + roomCode), {
            drawn: [],
            last: '-'
        });
    }
};

// --- LOGICA GIOCATORE (CARTELLA) ---
window.startPlayer = function() {
    roomCode = document.getElementById('room-code').value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('player-screen').classList.remove('hidden');
    document.getElementById('display-room').innerText = roomCode;

    window.generateCard();

    let previousLast = null;
    const lastRef = ref(db, 'rooms/' + roomCode + '/last');
    onValue(lastRef, (snapshot) => {
        const lastNum = snapshot.val() || '-';
        document.getElementById('player-last-num').innerText = lastNum;
        
        if (lastNum !== '-' && lastNum !== previousLast) {
            speakNumber(lastNum, true);
            previousLast = lastNum;
        }
    });
};

window.generateCard = function() {
    const cardContainer = document.getElementById('player-card');
    cardContainer.innerHTML = '';

    let grid = Array.from({ length: 3 }, () => Array(9).fill(0));
    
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
            cardContainer.appendChild(cell);
        }
    }
};
