const host = ["https://www", "gstatic", "com"].join(".");
const base = host + "/firebasejs/11.0.1/";
const { initializeApp } = await import(base + "firebase-app.js");
const { getDatabase, ref, set, update, push, get, onValue, onDisconnect, runTransaction } = await import(base + "firebase-database.js");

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
let operatorName = "";
let isHostUser = false;
let drawnNumbers = [];
let myCards = [];
let roomState = {};
let pendingClaim = null;
let allRoomsCache = {};
let myClaimedPrizes = new Set();
let myPlayerKey = null;
let myPurchasedCardsCount = 0;


const PRIZE_LEVELS = [
    { key: 'ambo', label: 'AMBO', count: 2, pct: 0.05 },
    { key: 'terno', label: 'TERNO', count: 3, pct: 0.10 },
    { key: 'quaterna', label: 'QUATERNA', count: 4, pct: 0.15 },
    { key: 'cinquina', label: 'CINQUINA', count: 5, pct: 0.20 },
    { key: 'tombola', label: 'TOMBOLA', count: 15, pct: 0.50 }
];

const roomInput = document.getElementById('room-code');
const roomsSelect = document.getElementById('active-rooms-select');
const nameInput = document.getElementById('player-name');

function generateDefaultRoomCode() {
    const now = new Date();
    const gg = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const aa = String(now.getFullYear()).slice(-2);
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${gg}${mm}${aa}_${hh}${min}${ss}`;
}
roomInput.value = generateDefaultRoomCode();

onValue(ref(db, 'rooms'), (snapshot) => {
    allRoomsCache = snapshot.val() || {};
    const previousChoice = roomsSelect.value;
    roomsSelect.innerHTML = '';

    const activeKeys = Object.keys(allRoomsCache).filter(k => allRoomsCache[k] && allRoomsCache[k].hostActive === true);

    if (activeKeys.length === 0) {
        const opt = document.createElement('option');
        opt.value = "";
        opt.textContent = "-- Nessuna stanza attiva al momento --";
        roomsSelect.appendChild(opt);
    } else {
        activeKeys.forEach(code => {
            const r = allRoomsCache[code];
            const started = (r.drawn && r.drawn.length > 0);
            const ended = r.gameOver === true;
            const statusText = ended ? 'Terminata' : (started ? 'In corso' : 'Aperta');
            const opt = document.createElement('option');
            opt.value = code;
            opt.textContent = `${code} (Banco: ${r.hostName || 'Host'} - ${statusText})`;
            roomsSelect.appendChild(opt);
        });
        if (previousChoice && activeKeys.includes(previousChoice)) {
            roomsSelect.value = previousChoice;
        }
    }
    updateSetupValidation();
});
function updateSetupValidation() {
    const selectedPlayerRoom = roomsSelect.value;
    const playerBtn = document.getElementById('player-btn');
    const gameMsg = document.getElementById('game-started-msg');
    const pRoomData = allRoomsCache[selectedPlayerRoom] || {};
    const gameStarted = (pRoomData.drawn && pRoomData.drawn.length > 0) || pRoomData.gameOver === true;

    const typedName = nameInput.value.trim().toLowerCase();

    // Verifica se il nome digitato appartiene a un giocatore DISCONNESSO nella stanza selezionata
    const isReconnectingPlayer = Boolean(
        typedName &&
        pRoomData.players &&
        Object.values(pRoomData.players).some(
            p => p.name && p.name.toLowerCase() === typedName && p.online === false
        )
    );

    if (!selectedPlayerRoom) {
        playerBtn.disabled = true;
        gameMsg.classList.add('hidden');
    } else if (gameStarted && !isReconnectingPlayer && pRoomData.gameOver !== true) {
        playerBtn.disabled = true;
        gameMsg.classList.remove('hidden');
    } else if (pRoomData.gameOver === true) {
        playerBtn.disabled = true;
        gameMsg.classList.remove('hidden');
    } else {
        playerBtn.disabled = false;
        gameMsg.classList.add('hidden');
    }

    const typedHostRoom = roomInput.value.trim().toUpperCase();
    const hostBtn = document.getElementById('host-btn');
    const hostMsg = document.getElementById('host-taken-msg');
    const hRoomData = allRoomsCache[typedHostRoom] || {};

    if (hRoomData.hostActive === true) {
        hostBtn.disabled = true;
        hostMsg.classList.remove('hidden');
    } else {
        hostBtn.disabled = false;
        hostMsg.classList.add('hidden');
    }

    const nameMsg = document.getElementById('name-taken-msg');
    const targetRoom = selectedPlayerRoom || typedHostRoom;
    const targetData = allRoomsCache[targetRoom] || {};
    const existingOnlineNames = [];

    if (targetData.hostName) existingOnlineNames.push(targetData.hostName.toLowerCase());
    if (targetData.players) {
        Object.values(targetData.players).forEach(p => {
            // Segnala il nome come "già in uso" SOLO se il giocatore è attualmente online
            if (p.name && p.online !== false) {
                existingOnlineNames.push(p.name.toLowerCase());
            }
        });
    }

    if (typedName && existingOnlineNames.includes(typedName)) {
        nameMsg.classList.remove('hidden');
    } else {
        nameMsg.classList.add('hidden');
    }
}


roomsSelect.addEventListener('change', updateSetupValidation);
roomInput.addEventListener('input', updateSetupValidation);
nameInput.addEventListener('input', updateSetupValidation);

function unlockSpeech() {
    if ('speechSynthesis' in window) {
        const silent = new SpeechSynthesisUtterance("");
        window.speechSynthesis.speak(silent);
    }
}

function speakText(text, isPlayer = false) {
    const toggleId = isPlayer ? 'player-voice-enabled' : 'voice-enabled';
    const toggle = document.getElementById(toggleId);
    if (!toggle || !toggle.checked) return;
    
    if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'it-IT';
        utterance.rate = 0.95;
        window.speechSynthesis.speak(utterance);
    }
}

function formatEuro(val) {
    return val.toFixed(2).replace('.', ',') + " \u20AC";
}

function calculatePrizesMap(totalPot, cardPrice) {
    const unit = cardPrice > 0 ? cardPrice : 0.01;
    const map = {};
    let allocated = 0;

    PRIZE_LEVELS.forEach(p => {
        if (p.key !== 'tombola') {
            const raw = totalPot * p.pct;
            // Arrotonda per difetto al multiplo esatto del prezzo della cartella
            const rounded = Math.floor((raw + 0.0001) / unit) * unit;
            map[p.key] = Number(rounded.toFixed(2));
            allocated += map[p.key];
        }
    });

    // Tutti gli scarti vanno sulla Tombola (così la somma dei premi = 100% del montepremi)
    map['tombola'] = Number(Math.max(0, totalPot - allocated).toFixed(2));
    return map;
}

function getActiveTotalCards(data) {
    let active = (data && data.hostCards !== undefined) ? (parseInt(data.hostCards) || 0) : 6;
    if (data && data.players) {
        Object.values(data.players).forEach(p => {
            if (p.online !== false) {
                active += (parseInt(p.cards) || 0);
            }
        });
    }
    return active;
}




function buildHostBoardCards() {
    let cards = [];
    for (let c = 0; c < 6; c++) {
        let rowOffset = Math.floor(c / 2) * 3;
        let colOffset = (c % 2) * 5;
        let rows = [[], [], []];
        for (let r = 0; r < 3; r++) {
            for (let k = 0; k < 5; k++) {
                let num = (rowOffset + r) * 10 + (colOffset + k + 1);
                rows[r].push(num);
            }
        }
        cards.push({ id: c + 1, rows });
    }
    return cards;
}
function renderFinalSummary(data, totalPot) {
    const summaryPanel = document.getElementById('final-summary-panel');
    const summaryBody = document.getElementById('final-summary-list');
    if (!summaryPanel || !summaryBody) return;

    if (data.gameOver !== true) {
        summaryPanel.classList.add('hidden');
        return;
    }

    summaryPanel.classList.remove('hidden');
    const events = data.events ? Object.values(data.events) : [];
	
	const price = parseFloat(data.cardPrice) || 0;
    const prizesMap = calculatePrizesMap(totalPot, price);


    const byPrize = {};
    events.forEach(ev => {
        if (!byPrize[ev.prize]) byPrize[ev.prize] = [];
        byPrize[ev.prize].push(ev);
    });

    const winnersTotals = {};

    PRIZE_LEVELS.forEach(p => {
        const list = byPrize[p.label] || [];
        if (list.length > 0) {
            const prizeTotal = prizesMap[p.key] || 0;
            const share = prizeTotal / list.length;
            list.forEach(ev => {
                if (!winnersTotals[ev.player]) {
                    winnersTotals[ev.player] = { prizes: [], total: 0 };
                }
                const splitNote = list.length > 1 ? ` - ex aequo` : ``;
                winnersTotals[ev.player].prizes.push(`${p.label} (${formatEuro(share)}${splitNote})`);
                winnersTotals[ev.player].total += share;
            });
        }
    });

    const entries = Object.entries(winnersTotals).sort((a, b) => b[1].total - a[1].total);
    if (entries.length === 0) {
        summaryBody.innerHTML = `<tr><td colspan="3">Nessun premio registrato.</td></tr>`;
    } else {
        summaryBody.innerHTML = entries.map(([name, info]) => `
            <tr>
                <td><strong>${name}</strong></td>
                <td>${info.prizes.join('<br>')}</td>
                <td class="debt-banco" style="font-size:17px;">${formatEuro(info.total)}</td>
            </tr>
        `).join('');
    }
}

function updateGlobalUI(data) {
    roomState = data || {};
    drawnNumbers = roomState.drawn || [];
    const price = parseFloat(roomState.cardPrice) || 0;
    const totalCards = getActiveTotalCards(roomState);
    const totalPot = price * totalCards;
    const prizesMap = calculatePrizesMap(totalPot, price);
    const claimed = roomState.claimed || {};
    const events = roomState.events ? Object.values(roomState.events) : [];
    const isGameOver = roomState.gameOver === true;

    if (isGameOver && typeof stopAutoDraw === 'function') {
        stopAutoDraw(true);
    }

    const prizesPanel = document.getElementById('prizes-panel');
    if (drawnNumbers.length > 0 && price > 0) {
        prizesPanel.classList.remove('hidden');
        document.getElementById('total-cards-display').innerText = totalCards;
        document.getElementById('total-pot-display').innerText = formatEuro(totalPot);

        PRIZE_LEVELS.forEach(p => {
            document.getElementById('val-' + p.key).innerText = formatEuro(prizesMap[p.key] || 0);
            const cardEl = document.getElementById('prize-card-' + p.key);
            if ((claimed[p.key] && claimed[p.key].turn < drawnNumbers.length) || isGameOver) {
                cardEl.classList.add('won');
            } else {
                cardEl.classList.remove('won');
            }
        });
    } else {
        prizesPanel.classList.add('hidden');
    }

    const eventsBanner = document.getElementById('events-banner');
    if (events.length > 0) {
        eventsBanner.classList.remove('hidden');
        eventsBanner.innerHTML = events.map(ev => `<div class="event-row">\uD83C\uDFC6 <strong>${ev.player}</strong> ha fatto <strong>${ev.prize}</strong> sulla <strong>${ev.card}</strong> (${ev.amount})!</div>`).join('');
    } else {
        eventsBanner.classList.add('hidden');
        eventsBanner.innerHTML = '';
    }

    renderFinalSummary(roomState, totalPot);

    if (typeof renderMicroBoard === 'function') {
        renderMicroBoard();
    }

    const drawBtn = document.getElementById('draw-btn');
    if (drawBtn) {
        drawBtn.disabled = isGameOver;
        drawBtn.innerText = isGameOver ? "Partita Terminata (Tombola!)" : "\uD83C\uDFB1 Estrai Numero";
    }

    if (isHostUser) {
        updateDebtsTable(roomState, price);
        evaluateHostBoardForClaim();
    } else {
        evaluateMyCardsForClaim();
    }
}




function updateDebtsTable(data, price) {
    const tbody = document.getElementById('debts-list');
    if (!tbody) return;

    const hostCards = (data && data.hostCards !== undefined) ? (parseInt(data.hostCards) || 0) : 6;

    let rowsHtml = `<tr>
        <td><strong>${data.hostName || operatorName}</strong> (Banco)</td>
        <td>${hostCards}</td>
        <td class="debt-banco">${formatEuro(hostCards * price)} ${hostCards === 0 ? '(Solo Banco)' : '(Banco)'}</td>
    </tr>`;
    // ... il resto della funzione rimane identico ...


    let totalPlayersDebt = 0;
    if (data.players) {
        Object.values(data.players).forEach(p => {
            const isOnline = p.online !== false;
            const debt = isOnline ? (p.cards || 0) * price : 0;
            totalPlayersDebt += debt;

            if (isOnline) {
                rowsHtml += `<tr>
                    <td>${p.name}</td>
                    <td>${p.cards}</td>
                    <td class="debt-amount">${formatEuro(debt)}</td>
                </tr>`;
            } else {
                rowsHtml += `<tr style="opacity: 0.6; background: #fff3cd;">
                    <td>${p.name} <span style="color:#856404; font-size:0.85em; font-weight:bold;">(Disconnesso)</span></td>
                    <td>${p.cards}</td>
                    <td class="debt-amount" style="color:#6c757d;">0,00 € (in pausa)</td>
                </tr>`;
            }
        });
    }

    rowsHtml += `<tr style="background:#f8f9fa; font-weight:bold;">
        <td colspan="2">Totale da incassare dai giocatori:</td>
        <td class="debt-amount">${formatEuro(totalPlayersDebt)}</td>
    </tr>`;

    tbody.innerHTML = rowsHtml;
}


window.startHost = async function() {
    operatorName = nameInput.value.trim();
    roomCode = roomInput.value.trim().toUpperCase();
    const price = parseFloat(document.getElementById('card-price').value);
    const hostCardsEl = document.getElementById('host-card-count');
    const hostCardsCount = hostCardsEl ? (parseInt(hostCardsEl.value) || 0) : 6;

    if (!operatorName) return showErrorMessage("Inserisci il tuo nome prima di iniziare!", true);
    if (!roomCode) return showErrorMessage("Inserisci un codice stanza!", true);
    if (isNaN(price) || price <= 0) return showErrorMessage("Inserisci un costo valido per cartella!", true);

    unlockSpeech();

    const snap = await get(ref(db, 'rooms/' + roomCode));
    const existing = snap.val() || {};
    if (existing.players) {
        const dup = Object.values(existing.players).some(p => p.name && p.name.toLowerCase() === operatorName.toLowerCase());
        if (dup) return showErrorMessage("Questo nome \u00E8 gi\u00E0 usato da un giocatore nella stanza!", true);
    }

    isHostUser = true;
    myCards = buildHostBoardCards().slice(0, hostCardsCount);

    const hostRef = ref(db, 'rooms/' + roomCode + '/hostActive');
    await set(hostRef, true);
    onDisconnect(hostRef).set(false);

    await set(ref(db, 'rooms/' + roomCode), {
        hostActive: true,
        hostName: operatorName,
        cardPrice: price,
        hostCards: hostCardsCount,
        totalCards: hostCardsCount,
        players: {},
        drawn: [],
        last: '-',
        claimed: {},
        events: {},
        gameOver: false
    });

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('host-screen').classList.remove('hidden');
    document.getElementById('host-display-name').innerText = operatorName;
    document.getElementById('host-display-room').innerText = roomCode;

    createBoardUI();

    onValue(ref(db, 'rooms/' + roomCode), (snapshot) => {
        const data = snapshot.val() || {};
        if (data.hostActive === false && drawnNumbers.length === 0) {
            location.reload();
            return;
        }
        updateGlobalUI(data);
        document.getElementById('host-last-num').innerText = data.last || '-';
        updateBoardUI();
    });
};



window.releaseHost = async function() {
    const ok = await showConfirmModal(
        "\uD83D\uDEAA Chiudi Stanza",
        "Vuoi davvero chiudere la stanza? Tutti i giocatori verranno scollegati.",
        "Chiudi Stanza",
        true
    );
    if (!ok) return;

    if (typeof stopAutoDraw === 'function') {
        stopAutoDraw(true);
    }

    update(ref(db, 'rooms/' + roomCode), { hostActive: false });
    location.reload();
};

function createBoardUI() {
    const board = document.getElementById('board');
    board.innerHTML = '';
    const hostCards = buildHostBoardCards();
    const activeCount = Array.isArray(myCards) ? myCards.length : 6;

    hostCards.forEach((card, index) => {
        const isPlayed = index < activeCount;
        const subWrapper = document.createElement('div');
        subWrapper.className = 'board-subcard';

        if (!isPlayed) {
            subWrapper.style.opacity = '0.45';
            subWrapper.style.filter = 'grayscale(85%)';
            subWrapper.style.backgroundColor = '#f1f3f5';
        }

        const title = document.createElement('div');
        title.className = 'board-subcard-title';
        title.innerText = isPlayed
            ? `Cartella Banco ${card.id}`
            : `Cartella Banco ${card.id} (Non giocata)`;
        if (!isPlayed) {
            title.style.color = '#6c757d';
        }
        subWrapper.appendChild(title);

        const subGrid = document.createElement('div');
        subGrid.className = 'board-subcard-grid';

        card.rows.forEach(row => {
            row.forEach(num => {
                const cell = document.createElement('div');
                cell.className = 'cell';
                cell.id = 'cell-' + num;
                cell.innerText = num;
                subGrid.appendChild(cell);
            });
        });

        subWrapper.appendChild(subGrid);
        board.appendChild(subWrapper);
    });
}

function updateBoardUI() {
    for (let i = 1; i <= 90; i++) {
        const cell = document.getElementById('cell-' + i);
        if (cell) {
            if (drawnNumbers.includes(i)) cell.classList.add('drawn');
            else cell.classList.remove('drawn');
        }
    }
}

window.drawNumber = function() {
    if (roomState.gameOver === true) return;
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

speakText(newNum.toString(), false);
};


window.resetGame = async function() {
    const ok = await showConfirmModal(
        "\uD83D\uDD04 Nuova Partita",
        "Vuoi davvero azzerare il tabellone e iniziare una nuova partita?",
        "Inizia Nuova Partita"
    );
    if (!ok) return;

    if (typeof stopAutoDraw === 'function') {
        stopAutoDraw(true);
    }


    myClaimedPrizes.clear();
    const price = parseFloat(document.getElementById('card-price').value) || 1.00;
    const currentHostCards = roomState.hostCards !== undefined ? (parseInt(roomState.hostCards) || 0) : 6;

    myCards = buildHostBoardCards().slice(0, currentHostCards);

    // Mantiene nella nuova partita solo i giocatori attualmente online
    const activePlayers = {};
    if (roomState.players) {
        Object.entries(roomState.players).forEach(([k, p]) => {
            if (p.online !== false) {
                activePlayers[k] = p;
            }
        });
    }

    set(ref(db, 'rooms/' + roomCode), {
        hostActive: true,
        hostName: operatorName,
        cardPrice: price,
        hostCards: currentHostCards,
        totalCards: getActiveTotalCards(roomState),
        players: activePlayers,
        drawn: [],
        last: '-',
        claimed: {},
        events: {},
        gameOver: false
    });
};





function evaluateHostBoardForClaim() {
    const claimBar = document.getElementById('host-claim-bar');
    const claimBtn = document.getElementById('host-claim-btn');
    if (!claimBar || !claimBtn || !myCards || myCards.length === 0 || drawnNumbers.length === 0 || roomState.gameOver === true) {
        if (claimBar) {
            claimBar.classList.add('hidden');
            pendingClaim = null;
        }
        return;
    }

    const claimed = roomState.claimed || {};
    const currentTurn = drawnNumbers.length;

    let highestClaimedPastIndex = -1;
    PRIZE_LEVELS.forEach((p, idx) => {
        if (claimed[p.key] && claimed[p.key].turn < currentTurn) {
            highestClaimedPastIndex = idx;
        }
    });

    const availablePrizes = PRIZE_LEVELS.filter((p, idx) => 
        idx > highestClaimedPastIndex &&
        (!claimed[p.key] || claimed[p.key].turn === currentTurn) &&
        !myClaimedPrizes.has(p.key)
    );

    if (availablePrizes.length === 0) {
        claimBar.classList.add('hidden');
        pendingClaim = null;
        return;
    }

    let foundMatch = null;
    for (const prize of availablePrizes) {
        for (const card of myCards) {
            if (prize.key === 'tombola') {
                if (card.rows.flat().every(n => drawnNumbers.includes(n))) {
                    foundMatch = { prize, cardId: card.id };
                    break;
                }
            } else {
                for (const row of card.rows) {
                    if (hasConsecutiveRowMatch(row, (n) => drawnNumbers.includes(n), prize.count)) {
                        foundMatch = { prize, cardId: card.id };
                        break;
                    }
                }
            }
            if (foundMatch) break;
        }
        if (foundMatch) break;
    }

    if (foundMatch) {
        const cardLabel = `Tabellone (Cartella Banco ${foundMatch.cardId})`;
        pendingClaim = { prize: foundMatch.prize, cardLabel };
        claimBtn.innerText = `Dichiara ${foundMatch.prize.label} (${cardLabel})!`;
        claimBar.classList.remove('hidden');
    } else {
        pendingClaim = null;
        claimBar.classList.add('hidden');
    }
}



// Ignora le caselle grigie (0) e controlla se ci sono 'targetCount' numeri consecutivi tra i 5 della riga
function hasConsecutiveRowMatch(rowArray, isValidFn, targetCount) {
    const onlyNumbers = rowArray.filter(val => val !== 0);
    let consecutive = 0;

    for (let i = 0; i < onlyNumbers.length; i++) {
        if (isValidFn(onlyNumbers[i])) {
            consecutive++;
            if (consecutive >= targetCount) return true;
        } else {
            consecutive = 0;
        }
    }
    return false;
}


function evaluateMyCardsForClaim() {
    const claimBar = document.getElementById('player-claim-bar');
    const claimBtn = document.getElementById('player-claim-btn');
    if (!claimBar || !claimBtn || drawnNumbers.length === 0 || roomState.gameOver === true) {
        if (claimBar) claimBar.classList.add('hidden');
        return;
    }

    const claimed = roomState.claimed || {};
    const currentTurn = drawnNumbers.length;

    // Se un premio superiore (es. Terno) è già stato dichiarato nei turni precedenti,
    // i premi inferiori (es. Ambo) non sono più dichiarabili
    let highestClaimedPastIndex = -1;
    PRIZE_LEVELS.forEach((p, idx) => {
        if (claimed[p.key] && claimed[p.key].turn < currentTurn) {
            highestClaimedPastIndex = idx;
        }
    });

    const availablePrizes = PRIZE_LEVELS.filter((p, idx) => 
        idx > highestClaimedPastIndex &&
        (!claimed[p.key] || claimed[p.key].turn === currentTurn) &&
        !myClaimedPrizes.has(p.key)
    );

    if (availablePrizes.length === 0) {
        claimBar.classList.add('hidden');
        pendingClaim = null;
        return;
    }

    let foundMatch = null;
    for (const prize of availablePrizes) {
        for (const card of myCards) {
            if (prize.key === 'tombola') {
                const all15 = card.rows.flat().filter(n => n !== 0);
                if (all15.every(n => card.marked.has(n) && drawnNumbers.includes(n))) {
                    foundMatch = { prize, cardId: card.id };
                    break;
                }
            } else {
                for (const row of card.rows) {
                    const isValid = (n) => card.marked.has(n) && drawnNumbers.includes(n);
                    if (hasConsecutiveRowMatch(row, isValid, prize.count)) {
                        foundMatch = { prize, cardId: card.id };
                        break;
                    }
                }
            }
            if (foundMatch) break;
        }
        if (foundMatch) break;
    }

    if (foundMatch) {
        const cardLabel = `Cartella ${foundMatch.cardId}`;
        pendingClaim = { prize: foundMatch.prize, cardLabel };
        claimBtn.innerText = `Dichiara ${foundMatch.prize.label} (${cardLabel})!`;
        claimBar.classList.remove('hidden');
    } else {
        pendingClaim = null;
        claimBar.classList.add('hidden');
    }
}


window.toggleHintsVisibility = function() {
    const hintsToggle = document.getElementById('player-hints-enabled');
    const alertBox = document.getElementById('number-alert');
    if (!hintsToggle || !alertBox) return;

    if (hintsToggle.checked) alertBox.classList.remove('hidden');
    else alertBox.classList.add('hidden');
};

window.startPlayer = async function() {
    operatorName = nameInput.value.trim();
    roomCode = roomsSelect.value;
    const rawSelection = document.getElementById('card-count').value;
    const count = rawSelection.startsWith('6') ? 6 : (parseInt(rawSelection) || 1);

    if (!operatorName) return showErrorMessage("Inserisci il tuo nome prima di iniziare!", true);
    if (!roomCode) return showErrorMessage("Seleziona una stanza attiva dall'elenco!", true);

    unlockSpeech();

    const snap = await get(ref(db, 'rooms/' + roomCode));
    const existing = snap.val() || {};
    const nameLower = operatorName.toLowerCase();

    if (existing.hostName && existing.hostName.toLowerCase() === nameLower) {
        return showErrorMessage("Questo nome \u00E8 usato dal Tabellone! Scegli un altro nome.", true);
    }

    // Controlla se il giocatore era gi\u00E0 in partita ed \u00E8 caduto (per farlo rientrare)
    let reconnectKey = null;
    let reconnectData = null;
    if (existing.players) {
        for (const [k, p] of Object.entries(existing.players)) {
            if (p.name && p.name.toLowerCase() === nameLower) {
                if (p.online !== false) {
                    return showErrorMessage("Questo nome \u00E8 gi\u00E0 connesso in partita!", true);
                } else {
                    reconnectKey = k;
                    reconnectData = p;
                }
            }
        }
    }

    // Blocca i nuovi ingressi a partita iniziata, ma permette il rientro a chi era caduto
    const alreadyStarted = (existing.drawn && existing.drawn.length > 0) || (existing.last && existing.last !== '-');
    if (alreadyStarted && !reconnectKey) {
        return showErrorMessage("Partita gi\u00E0 iniziata! Puoi entrare solo se stai rientrando con il tuo nome.", true);
    }

    isHostUser = false;
    let playerRef;
    const storageKey = `tombola_backup_${roomCode}_${nameLower}`;

    if (reconnectKey) {
        // RIENTRO DOPO DISCONNESSIONE
        myPlayerKey = reconnectKey;
        myPurchasedCardsCount = reconnectData.cards || count;
        playerRef = ref(db, 'rooms/' + roomCode + '/players/' + myPlayerKey);
        await update(playerRef, { online: true });
    } else {
        // NUOVO INGRESSO
        playerRef = push(ref(db, 'rooms/' + roomCode + '/players'));
        myPlayerKey = playerRef.key;
        myPurchasedCardsCount = count;
        await set(playerRef, { name: operatorName, cards: count, online: true });
        localStorage.removeItem(storageKey);

        runTransaction(ref(db, 'rooms/' + roomCode + '/totalCards'), (current) => {
            return (current || 0) + count;
        });
    }

    // Avvisa Firebase se il giocatore perde la connessione
    onDisconnect(playerRef).update({ online: false });

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('player-screen').classList.remove('hidden');
    document.getElementById('display-name').innerText = operatorName;
    document.getElementById('display-room').innerText = roomCode;

    // Ripristina le vecchie cartelle se salvate sul dispositivo, altrimenti le genera
    const savedBackup = localStorage.getItem(storageKey);
    if (reconnectKey && savedBackup) {
        restoreCardsFromBackup(JSON.parse(savedBackup));
    } else {
        window.generateAllCards();
        saveCardsBackup(storageKey);
    }
    window.toggleHintsVisibility();

    let previousLast = null;
    let hadDrawnNumbers = false;
    let needsReconnectSync = Boolean(reconnectKey);

    onValue(ref(db, 'rooms/' + roomCode), (snapshot) => {
        const data = snapshot.val() || {};

        // Se il Tabellone chiude la stanza, riporta il giocatore alla schermata iniziale
        if (data.hostActive === false) {
            localStorage.removeItem(storageKey);
            location.reload();
            return;
        }

        const drawn = data.drawn || [];
        const lastNum = data.last || '-';

        // Appena il Tabellone azzera i numeri per una Nuova Partita, pulisce subito le cartelle del giocatore
        if (drawn.length > 0) {
            hadDrawnNumbers = true;
        } else if (hadDrawnNumbers && drawn.length === 0 && lastNum === '-') {
            hadDrawnNumbers = false;
            myClaimedPrizes.clear();
            previousLast = null;
            window.generateAllCards();
            saveCardsBackup(storageKey);
            const alertBox = document.getElementById('number-alert');
            if (alertBox) {
                alertBox.className = 'alert-box';
                alertBox.innerText = "Nuova partita iniziata dal Tabellone! Cartelle azzerate.";
            }
        }

        // Segna i numeri usciti SOLO UNA VOLTA al rientro dopo una disconnessione
        if (needsReconnectSync && drawn.length > 0) {
            syncMissedNumbersOnCards(drawn);
            saveCardsBackup(storageKey);
            needsReconnectSync = false;
        }

        updateGlobalUI(data);

        const changeBtn = document.getElementById('change-cards-btn');
        const leaveBtn = document.getElementById('leave-game-btn');

        if (drawn.length > 0 || lastNum !== '-') {
            changeBtn.classList.add('hidden');
            if (leaveBtn) leaveBtn.classList.add('hidden');
        } else {
            changeBtn.classList.remove('hidden');
            if (leaveBtn) leaveBtn.classList.remove('hidden');
        }

        document.getElementById('player-last-num').innerText = lastNum;
        
        if (lastNum !== '-' && lastNum !== previousLast) {
            speakText(lastNum.toString(), true);
            checkNumberInCards(Number(lastNum));
            previousLast = lastNum;
        }
    });
};





window.leaveGame = async function() {
    if (drawnNumbers.length > 0) {
        return showErrorMessage("La partita \u00E8 gi\u00E0 iniziata, non puoi pi\u00F9 uscire!");
    }

    const ok = await showConfirmModal(
        "\uD83D\uDEAA Esci dalla Stanza",
        "Vuoi davvero uscire dalla stanza e annullare le tue cartelle?",
        "Esci",
        true
    );
    if (!ok) return;

    if (myPlayerKey && roomCode) {
        const minHostCards = (roomState && roomState.hostCards !== undefined)
            ? (parseInt(roomState.hostCards) || 0)
            : 6;

        // Rimuove il giocatore dall'elenco quote del Tabellone
        await set(ref(db, `rooms/${roomCode}/players/${myPlayerKey}`), null);

        // Scala le sue cartelle dal totale per ricalcolare il montepremi
        await runTransaction(ref(db, `rooms/${roomCode}/totalCards`), (current) => {
            const updated = (current || 0) - myPurchasedCardsCount;
            return updated < minHostCards ? minHostCards : updated;
        });

        if (operatorName) {
            localStorage.removeItem(`tombola_backup_${roomCode}_${operatorName.toLowerCase()}`);
        }
    }

    location.reload();
};





function checkNumberInCards(num) {
    const alertBox = document.getElementById('number-alert');
    let matchingCards = [];

    myCards.forEach(card => {
        const allNums = card.rows.flat().filter(n => n !== 0);
        if (allNums.includes(num)) matchingCards.push("Cartella " + card.id);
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
    const rawSelection = document.getElementById('card-count').value;
    const container = document.getElementById('player-cards-container');
    container.innerHTML = '';
    myCards = [];

    if (rawSelection === '6_full90') {
        const sixGrids = generateFull90Series();
        sixGrids.forEach((grid, idx) => {
            myCards.push(renderCardGridUI(container, idx + 1, grid));
        });
    } else {
        const count = rawSelection === '6_random' ? 6 : (parseInt(rawSelection) || 1);
        for (let i = 0; i < count; i++) {
            myCards.push(createSingleCard(container, i + 1));
        }
    }

    const alertBox = document.getElementById('number-alert');
    alertBox.className = 'alert-box';
    alertBox.innerText = "Cartelle pronte! Attendi il primo numero.";
    window.toggleHintsVisibility();
    evaluateMyCardsForClaim();
};

// Genera 6 cartelle valide che contengono esattamente tutti i 90 numeri (1-90) senza ripetizioni
function generateFull90Series() {
    while (true) {
        // Suddivide i 90 numeri nelle 9 decine (colonne 0..8) e li mescola
        let colsPool = [];
        for (let c = 0; c < 9; c++) {
            let min = c === 0 ? 1 : c * 10;
            let max = c === 8 ? 90 : c * 10 + 9;
            let arr = [];
            for (let n = min; n <= max; n++) arr.push(n);
            colsPool.push(arr.sort(() => 0.5 - Math.random()));
        }

        // 18 righe totali (6 cartelle x 3 righe), ciascuna deve avere 5 numeri
        let rows = Array.from({ length: 18 }, () => Array(9).fill(0));
        let rowCounts = Array(18).fill(0);
        let success = true;

        // Assegna prima le colonne più lunghe (colonna 8 ha 11 numeri, colonna 0 ne ha 9)
        const colOrder = new Array(8, 1, 2, 3, 4, 5, 6, 7, 0);
        for (let c of colOrder) {
            let nums = colsPool[c];
            let candidateRows = [];
            for (let r = 0; r < 18; r++) {
                if (rowCounts[r] < 5) candidateRows.push(r);
            }
            if (candidateRows.length < nums.length) {
                success = false;
                break;
            }
            // Dà priorità alle righe con meno numeri per bilanciare
            candidateRows.sort((a, b) => (rowCounts[a] - rowCounts[b]) || (0.5 - Math.random()));
            for (let i = 0; i < nums.length; i++) {
                let r = candidateRows[i];
                rows[r][c] = nums[i];
                rowCounts[r]++;
            }
        }

        if (!success) continue;

        // Impacchetta in 6 cartelle da 3 righe e ordina verticalmente ogni colonna
        let cards = [];
        for (let k = 0; k < 6; k++) {
            let grid = [rows[k * 3], rows[k * 3 + 1], rows[k * 3 + 2]];
            for (let c = 0; c < 9; c++) {
                let colNums = [grid[0][c], grid[1][c], grid[2][c]].filter(n => n !== 0).sort((a, b) => a - b);
                let idx = 0;
                for (let r = 0; r < 3; r++) {
                    if (grid[r][c] !== 0) grid[r][c] = colNums[idx++];
                }
            }
            cards.push(grid);
        }
        return cards;
    }
}

function renderCardGridUI(container, cardNumber, grid) {
    const wrapper = document.createElement('div');
    wrapper.className = 'single-card-wrapper';
    const title = document.createElement('div');
    title.className = 'card-title';
    title.innerText = `Cartella ${cardNumber}`;
    wrapper.appendChild(title);

    const cardGrid = document.createElement('div');
    cardGrid.className = 'tombola-card';
    const markedSet = new Set();

    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
            const cell = document.createElement('div');
            const val = grid[r][c];
            if (val === 0) {
                cell.className = 'card-cell empty';
            } else {
                cell.className = 'card-cell';
                cell.innerText = val;
                cell.onclick = () => {
                    if (markedSet.has(val)) return;
                    if (!drawnNumbers.includes(val)) {
                        showErrorMessage(`Il numero ${val} non \u00E8 ancora uscito!`);
                        return;
                    }
                    cell.classList.add('marked');
                    markedSet.add(val);
                    evaluateMyCardsForClaim();

                    if (roomCode && operatorName) {
                        saveCardsBackup(`tombola_backup_${roomCode}_${operatorName.toLowerCase()}`);
                    }
                };
            }
            cardGrid.appendChild(cell);
        }
    }

    wrapper.appendChild(cardGrid);
    container.appendChild(wrapper);
    return { id: cardNumber, rows: grid, marked: markedSet };
}


let toastTimer = null;
function showErrorMessage(msg, isSetup = false) {
    const targetId = isSetup ? 'setup-error-toast' : 'error-toast';
    const toast = document.getElementById(targetId);
    if (!toast) return;
    toast.innerText = msg;
    toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.add('hidden');
    }, 3000);
}


function createSingleCard(container, cardNumber) {
    const wrapper = document.createElement('div');
    wrapper.className = 'single-card-wrapper';

    const title = document.createElement('div');
    title.className = 'card-title';
    title.innerText = `Cartella ${cardNumber}`;
    wrapper.appendChild(title);

    const cardGrid = document.createElement('div');
    cardGrid.className = 'tombola-card';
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
        let colNums = [grid[0][c], grid[1][c], grid[2][c]]
            .filter(n => n !== 0)
            .sort((a, b) => a - b);
        let idx = 0;
        for (let r = 0; r < 3; r++) {
            if (grid[r][c] !== 0) {
                grid[r][c] = colNums[idx++];
            }
        }
    }

    const markedSet = new Set();

    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 9; c++) {
            const cell = document.createElement('div');
            const val = grid[r][c];

            if (val === 0) {
                cell.className = 'card-cell empty';
            } else {
                cell.className = 'card-cell';
                cell.innerText = val;

                cell.onclick = () => {
                    // Se il numero è già segnato, non si può più rimuovere
                    if (markedSet.has(val)) {
                        return;
                    }

                    // Impedisce di segnare numeri non ancora estratti
                    if (!drawnNumbers.includes(val)) {
                        showErrorMessage(`Il numero ${val} non \u00E8 ancora uscito!`);
                        return;
                    }

                    cell.classList.add('marked');
                    markedSet.add(val);
                    evaluateMyCardsForClaim();
                };
            }

            cardGrid.appendChild(cell);
        }
    }

    wrapper.appendChild(cardGrid);
    container.appendChild(wrapper);

    return {
        id: cardNumber,
        rows: grid,
        marked: markedSet
    };
}


window.claimPrize = function() {
    if (!pendingClaim) return;

    const { prize, cardLabel } = pendingClaim;
    myClaimedPrizes.add(prize.key);

    const price = parseFloat(roomState.cardPrice) || 0;
    const totalCards = getActiveTotalCards(roomState);
    const prizesMap = calculatePrizesMap(price * totalCards, price);
    const amountStr = formatEuro(prizesMap[prize.key] || 0);

    const currentTurn = drawnNumbers.length;

    update(ref(db, 'rooms/' + roomCode + '/claimed/' + prize.key), {
        turn: currentTurn,
        player: operatorName,
        card: cardLabel
    });

    push(ref(db, 'rooms/' + roomCode + '/events'), {
        player: operatorName,
        prize: prize.label,
        card: cardLabel,
        amount: amountStr
    });

    if (prize.key === 'tombola') {
        update(ref(db, 'rooms/' + roomCode), { gameOver: true });
        speakText(`TOMBOLA! ${operatorName} ha vinto la tombola su ${cardLabel}! Partita terminata!`, !isHostUser);
    } else {
        speakText(`${operatorName} ha fatto ${prize.label} su ${cardLabel}!`, !isHostUser);
    }

    pendingClaim = null;
    if (isHostUser) evaluateHostBoardForClaim();
    else evaluateMyCardsForClaim();
};


function saveCardsBackup(storageKey) {
    if (!storageKey || !myCards || myCards.length === 0) return;
    const serializable = myCards.map(c => ({
        id: c.id,
        rows: c.rows,
        marked: Array.from(c.marked)
    }));
    localStorage.setItem(storageKey, JSON.stringify(serializable));
}

function restoreCardsFromBackup(savedList) {
    const container = document.getElementById('player-cards-container');
    container.innerHTML = '';
    myCards = [];
    savedList.forEach(item => {
        const cardObj = renderCardGridUI(container, item.id, item.rows);
        if (Array.isArray(item.marked)) {
            const cells = container.lastElementChild.querySelectorAll('.card-cell');
            let cellPointer = 0;
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 9; c++) {
                    const val = item.rows[r][c];
                    const cellEl = cells[cellPointer++];
                    if (val !== 0 && item.marked.includes(val)) {
                        cardObj.marked.add(val);
                        if (cellEl) cellEl.classList.add('marked');
                    }
                }
            }
        }
        myCards.push(cardObj);
    });
}


function syncMissedNumbersOnCards(drawnList) {
    if (!Array.isArray(drawnList) || drawnList.length === 0) return;
    const drawnSet = new Set(drawnList.map(Number));
    const cardWrappers = document.querySelectorAll('#player-cards-container .single-card-wrapper');

    myCards.forEach((card, cIdx) => {
        const cells = cardWrappers[cIdx] ? cardWrappers[cIdx].querySelectorAll('.card-cell') : [];
        let cellPointer = 0;
        for (let r = 0; r < 3; r++) {
            for (let c = 0; c < 9; c++) {
                const val = card.rows[r][c];
                const cellEl = cells[cellPointer++];
                if (val !== 0 && drawnSet.has(val) && !card.marked.has(val)) {
                    card.marked.add(val);
                    if (cellEl) cellEl.classList.add('marked');
                }
            }
        }
    });
    evaluateMyCardsForClaim();
}

function showConfirmModal(title, message, okLabel = "Conferma", isDanger = false) {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-confirm-modal');
        const titleEl = document.getElementById('confirm-modal-title');
        const textEl = document.getElementById('confirm-modal-text');
        const okBtn = document.getElementById('confirm-modal-ok');
        const cancelBtn = document.getElementById('confirm-modal-cancel');

        titleEl.innerText = title;
        textEl.innerText = message;
        okBtn.innerText = okLabel;
        okBtn.style.backgroundColor = isDanger ? '#dc3545' : '';

        modal.style.display = 'flex';

        const cleanup = (result) => {
            modal.style.display = 'none';
            okBtn.onclick = null;
            cancelBtn.onclick = null;
            resolve(result);
        };

        okBtn.onclick = () => cleanup(true);
        cancelBtn.onclick = () => cleanup(false);
    });
}

window.openMicroBoardModal = function() {
    renderMicroBoard();
    const modal = document.getElementById('micro-board-modal');
    if (modal) modal.style.display = 'flex';
};

window.closeMicroBoardModal = function() {
    const modal = document.getElementById('micro-board-modal');
    if (modal) modal.style.display = 'none';
};



function renderMicroBoard() {
    const grid = document.getElementById('micro-board-grid');
    if (!grid) return;

    const drawnSet = new Set((drawnNumbers || []).map(Number));
    const lastNum = drawnNumbers.length > 0 ? Number(drawnNumbers[drawnNumbers.length - 1]) : null;

    const countEl = document.getElementById('micro-drawn-count');
    const lastEl = document.getElementById('micro-last-num');
    if (countEl) countEl.innerText = drawnSet.size;
    if (lastEl) lastEl.innerText = lastNum || '-';

    let html = '';
    for (let n = 1; n <= 90; n++) {
        const isDrawn = drawnSet.has(n);
        const isLast = n === lastNum;
        let bg = '#f8f9fa';
        let color = '#adb5bd';
        let border = '1px solid #dee2e6';

        if (isLast) {
            bg = '#ffc107';
            color = '#000';
            border = '1px solid #d39e00';
        } else if (isDrawn) {
            bg = '#d90429';
            color = '#fff';
            border = '1px solid #b00320';
        }

        html += `<div style="aspect-ratio:1/1; display:flex; align-items:center; justify-content:center; border-radius:4px; font-size:0.8rem; font-weight:bold; background:${bg}; color:${color}; border:${border};">${n}</div>`;
    }
    grid.innerHTML = html;
}

let autoDrawInterval = null;
let autoDrawRemainingMs = 0;
let autoDrawDurationMs = 0;

window.toggleAutoDraw = function() {
    const select = document.getElementById('auto-draw-select');
    const seconds = select ? (parseInt(select.value) || 0) : 0;

    stopAutoDraw(false);

    if (seconds <= 0 || roomState.gameOver === true) return;

    autoDrawDurationMs = seconds * 1000;
    autoDrawRemainingMs = autoDrawDurationMs;

    const wrapper = document.getElementById('auto-timer-wrapper');
    if (wrapper) {
        wrapper.classList.remove('hidden');
        wrapper.style.display = 'inline-flex';
    }
    updateAutoTimerUI();

    autoDrawInterval = setInterval(() => {
        if (roomState.gameOver === true || drawnNumbers.length >= 90) {
            stopAutoDraw(true);
            return;
        }

        // Mette in pausa il timer se c'e' un premio pronto da dichiarare sul tabellone
        if (pendingClaim) return;

        autoDrawRemainingMs -= 100;
        if (autoDrawRemainingMs <= 0) {
            const drawBtn = document.getElementById('draw-btn');
            if (drawBtn && !drawBtn.disabled) {
                drawBtn.click();
            }
            autoDrawRemainingMs = autoDrawDurationMs;
        }
        updateAutoTimerUI();
    }, 100);
};

function stopAutoDraw(resetDropdown = true) {
    if (autoDrawInterval) {
        clearInterval(autoDrawInterval);
        autoDrawInterval = null;
    }
    const wrapper = document.getElementById('auto-timer-wrapper');
    if (wrapper) {
        wrapper.classList.add('hidden');
        wrapper.style.display = 'none';
    }
    if (resetDropdown) {
        const select = document.getElementById('auto-draw-select');
        if (select) select.value = "0";
    }
}

function updateAutoTimerUI() {
    const circle = document.getElementById('auto-timer-circle');
    const text = document.getElementById('auto-timer-text');
    const circumference = 106.81; // 2 * Math.PI * 17

    if (circle && autoDrawDurationMs > 0) {
        const progress = Math.max(0, autoDrawRemainingMs / autoDrawDurationMs);
        circle.style.strokeDashoffset = circumference * (1 - progress);
    }
    if (text) {
        text.innerText = Math.ceil(autoDrawRemainingMs / 1000);
    }
}
