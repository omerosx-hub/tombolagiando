// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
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
firebase.initializeApp(firebaseConfig);
const db = firebase.database();

let roomCode = "";
let drawnNumbers = [];

// Sintesi Vocale (Web Speech API)
function speakNumber(num, isPlayer = false) {
    const toggleId = isPlayer ? 'player-voice-enabled' : 'voice-enabled';
    if (!document.getElementById(toggleId).checked) return;
    
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel(); // Ferma eventuali letture precedenti
        const utterance = new SpeechSynthesisUtterance(num.toString());
        utterance.lang = 'it-IT';
        utterance.rate = 0.95;
        window.speechSynthesis.speak(utterance);
    }
}

// --- LOGICA TABELLONE (HOST) ---
function startHost() {
    roomCode = document.getElementById('room-code').value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('host-screen').classList.remove('hidden');

    createBoardUI();

    // Ascolta i cambiamenti su Firebase in tempo reale
    db.ref('rooms/' + roomCode).on('value', (snapshot) => {
        const data = snapshot.val() || {};
        drawnNumbers = data.drawn || [];
        const lastNum = data.last || '-';
        
        document.getElementById('host-last-num').innerText = lastNum;
        updateBoardUI();
    });
}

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
        if (drawnNumbers.includes(i)) {
            cell.classList.add('drawn');
        } else {
            cell.classList.remove('drawn');
        }
    }
}

function drawNumber() {
    if (drawnNumbers.length >= 90) return alert("Tutti i numeri sono stati estratti!");

    let available = [];
    for (let i = 1; i <= 90; i++) {
        if (!drawnNumbers.includes(i)) available.push(i);
    }

    const randomIndex = Math.floor(Math.random() * available.length);
    const newNum = available[randomIndex];
    drawnNumbers.push(newNum);

    // Salva su Firebase
    db.ref('rooms/' + roomCode).set({
        drawn: drawnNumbers,
        last: newNum
    });

    speakNumber(newNum, false);
}

function resetGame() {
    if (confirm("Vuoi davvero azzerare il tabellone e iniziare una nuova partita?")) {
        db.ref('rooms/' + roomCode).set({
            drawn: [],
            last: '-'
        });
    }
}

// --- LOGICA GIOCATORE (CARTELLA) ---
function startPlayer() {
    roomCode = document.getElementById('room-code').value.trim().toUpperCase();
    if (!roomCode) return alert("Inserisci un codice stanza!");

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('player-screen').classList.remove('hidden');
    document.getElementById('display-room').innerText = roomCode;

    generateCard();

    let previousLast = null;
    db.ref('rooms/' + roomCode + '/last').on('value', (snapshot) => {
        const lastNum = snapshot.val() || '-';
        document.getElementById('player-last-num').innerText = lastNum;
        
        if (lastNum !== '-' && lastNum !== previousLast) {
            speakNumber(lastNum, true);
            previousLast = lastNum;
        }
    });
}

function generateCard() {
    const cardContainer = document.getElementById('player-card');
    cardContainer.innerHTML = '';

    // Matrice 3 righe x 9 colonne
    let grid = Array.from({ length: 3 }, () => Array(9).fill(0));
    
    // Genera 15 numeri validi (5 per riga)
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

    // Ordina i numeri in verticale per colonna
    for (let c = 0; c < 9; c++) {
        let colNums = [grid[0][c], grid[1][c], grid[2][c]].filter(n => n !== 0).sort((a, b) => a - b);
        let idx = 0;
        for (let r = 0; r < 3; r++) {
            if (grid[r][c] !== 0) {
                grid[r][c] = colNums[idx++];
            }
        }
    }

    // Disegna la cartella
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
}
