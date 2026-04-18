// =====================
// SOCKET.IO - MULTIPLAYER
// =====================
const socket = io('http://localhost:3000');
const gameMode = localStorage.getItem('gameMode') || 'ai';
const playerData = JSON.parse(localStorage.getItem('player'));
let myPlayerNumber = 1;
let isMyTurn = true;

function showNotification(message, type) {
    let notif = document.getElementById('notification');
    if (!notif) {
        notif = document.createElement('div');
        notif.id = 'notification';
        notif.style.cssText = `
            position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
            padding: 12px 24px; border-radius: 8px; font-size: 14px; font-weight: bold;
            z-index: 9999; color: white; transition: opacity 0.3s;
        `;
        document.body.appendChild(notif);
    }
    notif.style.background = type === 'success' ? '#2ecc71' : type === 'error' ? '#e74c3c' : '#3498db';
    notif.style.opacity = '1';
    notif.textContent = message;
    setTimeout(() => notif.style.opacity = '0', 3000);
}

// =====================
// SETUP CANVAS
// =====================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

canvas.width = Math.min(window.innerWidth * 0.9, 800);
canvas.height = Math.min(window.innerHeight * 0.85, 620);

const GRID_COLS = 12;
const GRID_ROWS = 9;
const HEX_SIZE = Math.min(
    (canvas.width * 0.9) / (GRID_COLS * Math.sqrt(3)),
    (canvas.height * 0.9) / (GRID_ROWS * 1.5)
);

const TERRAIN_TYPES = {
    PLAINS:   { color: '#5a8a3c', label: 'Đồng bằng', walkable: true },
    FOREST:   { color: '#2d5a1b', label: 'Rừng',       walkable: false },
    MOUNTAIN: { color: '#8a7a6a', label: 'Núi',         walkable: false },
    WATER:    { color: '#2a6a9a', label: 'Biển',        walkable: false },
    DESERT:   { color: '#c8a84b', label: 'Sa mạc',      walkable: false },
};

// =====================
// TÍNH TỌA ĐỘ HEX
// =====================
const hexW = Math.sqrt(3) * HEX_SIZE;
const hexH = 2 * HEX_SIZE;
const totalW = hexW * GRID_COLS + hexW * 0.5;
const totalH = hexH * 0.75 * GRID_ROWS + hexH * 0.25;
const startX = (canvas.width - totalW) / 2 + hexW / 2;
const startY = (canvas.height - totalH) / 2 + hexH / 2;

function getHexCenter(row, col) {
    const offset = (row % 2 === 1) ? hexW / 2 : 0;
    const x = startX + col * hexW + offset;
    const y = startY + row * hexH * 0.75;
    return { x, y };
}

function getNeighbors(row, col) {
    const neighbors = [];
    const isOdd = row % 2 === 1;
    const dirs = isOdd
        ? [[-1,0],[-1,1],[0,1],[1,1],[1,0],[0,-1]]
        : [[-1,-1],[-1,0],[0,1],[1,0],[1,-1],[0,-1]];
    for (const [dr, dc] of dirs) {
        const nr = row + dr;
        const nc = col + dc;
        if (nr >= 0 && nr < GRID_ROWS && nc >= 0 && nc < GRID_COLS) {
            neighbors.push({ row: nr, col: nc });
        }
    }
    return neighbors;
}

function hexDistance(r1, c1, r2, c2) {
    const tocube = (r, c) => {
        const x = c - (r - (r & 1)) / 2;
        const z = r;
        const y = -x - z;
        return { x, y, z };
    };
    const a = tocube(r1, c1);
    const b = tocube(r2, c2);
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z));
}

// =====================
// TẠO MAP
// =====================
function generateMap() {
    const mapData = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        mapData[row] = [];
        for (let col = 0; col < GRID_COLS; col++) {
            mapData[row][col] = 'PLAINS';
        }
    }

    const terrainClusters = [
        { type: 'WATER',    count: 2, size: 14 },
        { type: 'FOREST',   count: 2, size: 12 },
        { type: 'MOUNTAIN', count: 2, size: 8  },
        { type: 'DESERT',   count: 1, size: 10 },
    ];

    for (const { type, count, size } of terrainClusters) {
        for (let c = 0; c < count; c++) {
            let centerRow, centerCol, attempts = 0;
            do {
                centerRow = Math.floor(Math.random() * GRID_ROWS);
                centerCol = Math.floor(Math.random() * GRID_COLS);
                attempts++;
            } while (mapData[centerRow][centerCol] !== 'PLAINS' && attempts < 20);

            const cluster = [{ row: centerRow, col: centerCol }];
            const visited = new Set([`${centerRow},${centerCol}`]);
            mapData[centerRow][centerCol] = type;

            let i = 0;
            while (cluster.length < size && i < cluster.length) {
                const current = cluster[i];
                const neighbors = getNeighbors(current.row, current.col);
                for (let j = neighbors.length - 1; j > 0; j--) {
                    const k = Math.floor(Math.random() * (j + 1));
                    [neighbors[j], neighbors[k]] = [neighbors[k], neighbors[j]];
                }
                for (const neighbor of neighbors) {
                    const key = `${neighbor.row},${neighbor.col}`;
                    if (!visited.has(key) && cluster.length < size) {
                        visited.add(key);
                        mapData[neighbor.row][neighbor.col] = type;
                        cluster.push(neighbor);
                    }
                }
                i++;
            }
        }
    }
    return mapData;
}

function findSpawnPoints(mapData) {
    const plains = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            if (mapData[row][col] === 'PLAINS') {
                plains.push({ row, col });
            }
        }
    }

    let maxDist = 0;
    let spawn1 = { row: 0, col: 0 };
    let spawn2 = { row: GRID_ROWS - 1, col: GRID_COLS - 1 };

    const samples = plains.length > 50
        ? plains.sort(() => Math.random() - 0.5).slice(0, 50)
        : plains;

    for (let i = 0; i < samples.length; i++) {
        for (let j = i + 1; j < samples.length; j++) {
            const dist = hexDistance(samples[i].row, samples[i].col, samples[j].row, samples[j].col);
            if (dist > maxDist) {
                maxDist = dist;
                spawn1 = samples[i];
                spawn2 = samples[j];
            }
        }
    }

    const clearZone = (row, col) => {
        for (let r = Math.max(0, row - 3); r <= Math.min(GRID_ROWS - 1, row + 3); r++) {
            for (let c = Math.max(0, col - 3); c <= Math.min(GRID_COLS - 1, col + 3); c++) {
                if (hexDistance(row, col, r, c) <= 3) {
                    mapData[r][c] = 'PLAINS';
                }
            }
        }
        mapData[row][col] = 'PLAINS';
    };

    clearZone(spawn1.row, spawn1.col);
    clearZone(spawn2.row, spawn2.col);

    return { spawn1, spawn2 };
}

const mapData = generateMap();
const { spawn1, spawn2 } = findSpawnPoints(mapData);

// =====================
// THÀNH TRÌ
// =====================
const castles = [
    { id: 1, player: 1, row: spawn1.row, col: spawn1.col, hp: 100, maxHp: 100 },
    { id: 2, player: 2, row: spawn2.row, col: spawn2.col, hp: 100, maxHp: 100 },
];

// Thành trì nhỏ trung lập (4 cái)
const smallCastles = [];
function placeSmallCastles() {
    const plains = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            if (mapData[row][col] === 'PLAINS') {
                const distToSpawn1 = hexDistance(row, col, spawn1.row, spawn1.col);
                const distToSpawn2 = hexDistance(row, col, spawn2.row, spawn2.col);
                if (distToSpawn1 > 3 && distToSpawn2 > 3) {
                    plains.push({ row, col });
                }
            }
        }
    }

    plains.sort(() => Math.random() - 0.5);
    const selected = [];
    for (const p of plains) {
        let tooClose = false;
        for (const s of selected) {
            if (hexDistance(p.row, p.col, s.row, s.col) < 3) {
                tooClose = true;
                break;
            }
        }
        if (!tooClose) {
            selected.push(p);
            if (selected.length === 4) break;
        }
    }

    selected.forEach((pos, idx) => {
        smallCastles.push({
            id: idx + 1,
            player: 0, // 0 = trung lập
            row: pos.row,
            col: pos.col,
            hp: 50,
            maxHp: 50
        });
    });
}
placeSmallCastles();

// =====================
// UNIT DATA
// =====================
const units = [
    { 
        id: 1, player: 1, 
        row: spawn1.row, 
        col: Math.min(spawn1.col + 1, GRID_COLS - 1),
        hp: 10, maxHp: 10, attack: 3, moveRange: 2, moved: false, attacked: false 
    },
    { 
        id: 2, player: 2, 
        row: spawn2.row, 
        col: Math.max(spawn2.col - 1, 0),
        hp: 10, maxHp: 10, attack: 3, moveRange: 2, moved: false, attacked: false 
    },
];

// =====================
// GAME STATE
// =====================
let currentPlayer = 1;
let selectedUnit = null;
let selectedHex = null;
let reachableHexes = [];
let attackableUnits = [];
let gameOver = false;
let winner = null;
let aiThinking = false;

// =====================
// SOCKET EVENTS
// =====================
if (gameMode === 'online') {
    socket.emit('findGame', playerData);

    socket.on('waiting', (data) => {
        showNotification(data.message, 'info');
    });

    socket.on('gameStart', (data) => {
        myPlayerNumber = data.playerNumber;
        isMyTurn = myPlayerNumber === 1;
        currentPlayer = 1;

        for (let row = 0; row < GRID_ROWS; row++) {
            for (let col = 0; col < GRID_COLS; col++) {
                mapData[row][col] = data.mapData[row][col];
            }
        }

        castles[0].row = data.spawn1.row;
        castles[0].col = data.spawn1.col;
        castles[1].row = data.spawn2.row;
        castles[1].col = data.spawn2.col;
        units[0].row = data.spawn1.row;
        units[0].col = data.spawn1.col + 1;
        units[1].row = data.spawn2.row;
        units[1].col = data.spawn2.col - 1;

        showNotification(`Tìm thấy đối thủ: ${data.opponent.username}! Bắt đầu thôi!`, 'success');
    });

    socket.on('opponentMove', (moveData) => {
        if (moveData.endTurn) {
            currentPlayer = myPlayerNumber;
            isMyTurn = true;
            units.forEach(u => { u.moved = false; u.attacked = false; });
        } else {
            const unit = units.find(u => u.id === moveData.unitId);
            if (unit) {
                unit.row = moveData.toRow;
                unit.col = moveData.toCol;
                unit.moved = true;
            }
        }
    });

    socket.on('opponentDisconnected', () => {
        showNotification('Đối thủ đã thoát! Bạn thắng! 🎉', 'success');
        gameOver = true;
        winner = myPlayerNumber;
    });

    socket.on('opponentWon', () => {
        showNotification('Đối thủ thắng rồi!', 'error');
        gameOver = true;
        winner = myPlayerNumber === 1 ? 2 : 1;
    });
}

// =====================
// GAME LOGIC
// =====================
function getReachableHexes(unit) {
    const reachable = [];
    const visited = new Set();
    const queue = [{ row: unit.row, col: unit.col, steps: 0 }];
    visited.add(`${unit.row},${unit.col}`);

    while (queue.length > 0) {
        const { row, col, steps } = queue.shift();
        if (steps > 0) reachable.push({ row, col });
        if (steps >= unit.moveRange) continue;

        for (const neighbor of getNeighbors(row, col)) {
            const key = `${neighbor.row},${neighbor.col}`;
            const terrain = mapData[neighbor.row][neighbor.col];
            const hasUnit = units.some(u => u.row === neighbor.row && u.col === neighbor.col);
            const hasCastle = castles.some(c => c.row === neighbor.row && c.col === neighbor.col);
            const hasSmallCastle = smallCastles.some(c => c.row === neighbor.row && c.col === neighbor.col);
            if (!visited.has(key) && TERRAIN_TYPES[terrain].walkable && !hasUnit && !hasCastle && !hasSmallCastle) {
                visited.add(key);
                queue.push({ row: neighbor.row, col: neighbor.col, steps: steps + 1 });
            }
        }
    }
    return reachable;
}

function getAttackableUnits(unit) {
    const neighbors = getNeighbors(unit.row, unit.col);
    const attackableEnemyUnits = units.filter(u =>
        u.player !== unit.player &&
        neighbors.some(n => n.row === u.row && n.col === u.col)
    );

    // Tấn công được thành trì địch và thành trì trung lập
    const attackableCastles = castles.filter(c =>
        c.player !== unit.player &&
        neighbors.some(n => n.row === c.row && n.col === c.col)
    );
    const attackableSmallCastles = smallCastles.filter(c =>
        c.player !== unit.player &&
        neighbors.some(n => n.row === c.row && n.col === c.col)
    );

    return [...attackableEnemyUnits, ...attackableCastles, ...attackableSmallCastles];
}

function performAttack(attacker, defender) {
    defender.hp -= attacker.attack;
    attacker.attacked = true;
    attacker.moved = true;

    // Kiểm tra thành trì chính bị phá hủy
    const castleIdx = castles.indexOf(defender);
    if (castleIdx !== -1 && defender.hp <= 0) {
        gameOver = true;
        winner = attacker.player;
        if (gameMode === 'online') {
            socket.emit('gameOver', { winnerPlayerNumber: myPlayerNumber });
        }
    }

    // Kiểm tra thành trì nhỏ bị chiếm
    const smallCastleIdx = smallCastles.indexOf(defender);
    if (smallCastleIdx !== -1 && defender.hp <= 0) {
        defender.player = attacker.player;
        defender.hp = defender.maxHp;
        showNotification(`Player ${attacker.player} chiếm được thành trì nhỏ! 🏰`, 'success');
    }

    // Kiểm tra unit bị tiêu diệt
    const unitIdx = units.indexOf(defender);
    if (unitIdx !== -1 && defender.hp <= 0) {
        units.splice(unitIdx, 1);
    }

    selectedUnit = null;
    selectedHex = null;
    reachableHexes = [];
    attackableUnits = [];
}

// =====================
// AI LOGIC
// =====================
function doAITurn() {
    if (gameOver) return;
    aiThinking = true;

    const aiUnit = units.find(u => u.player === 2);
    if (!aiUnit) return;
    const playerUnit = units.find(u => u.player === 1);
    const playerCastle = castles.find(c => c.player === 1);
    if (!playerUnit && !playerCastle) return;

    setTimeout(() => {
        const attackable = getAttackableUnits(aiUnit);
        if (attackable.length > 0) {
            performAttack(aiUnit, attackable[0]);
            if (!gameOver) endAITurn();
            return;
        }

        const target = playerUnit || playerCastle;
        const reachable = getReachableHexes(aiUnit);
        if (reachable.length > 0) {
            let bestHex = null;
            let bestDist = Infinity;
            for (const hex of reachable) {
                const dist = hexDistance(hex.row, hex.col, target.row, target.col);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestHex = hex;
                }
            }
            if (bestHex) {
                aiUnit.row = bestHex.row;
                aiUnit.col = bestHex.col;
                aiUnit.moved = true;
            }
            const attackable2 = getAttackableUnits(aiUnit);
            if (attackable2.length > 0) {
                performAttack(aiUnit, attackable2[0]);
                if (!gameOver) endAITurn();
                return;
            }
        }
        endAITurn();
    }, 800);
}

function endAITurn() {
    aiThinking = false;
    currentPlayer = 1;
    units.forEach(u => { u.moved = false; u.attacked = false; });
    selectedUnit = null;
    selectedHex = null;
    reachableHexes = [];
    attackableUnits = [];
}

// =====================
// VẼ HEX
// =====================
function drawHex(x, y, color, isSelected, isReachable, isAttackable) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = x + HEX_SIZE * Math.cos(angle);
        const py = y + HEX_SIZE * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();

    if (isSelected) {
        ctx.strokeStyle = '#ffdd00';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,220,0,0.25)';
        ctx.fill();
    } else if (isAttackable) {
        ctx.strokeStyle = '#ff4444';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,68,68,0.25)';
        ctx.fill();
    } else if (isReachable) {
        ctx.strokeStyle = '#00ff88';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,255,136,0.2)';
        ctx.fill();
    } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }
}

// =====================
// VẼ THÀNH TRÌ
// =====================
function drawCastle(castle, isMain) {
    const { x, y } = getHexCenter(castle.row, castle.col);

    // Màu thành trì
    let color;
    if (isMain) {
        color = castle.player === 1 ? '#c0392b' : '#2980b9';
    } else {
        color = castle.player === 0 ? '#7f8c8d' :
                castle.player === 1 ? '#e74c3c' : '#3498db';
    }

    // Vẽ ô hex thành trì
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const px = x + HEX_SIZE * Math.cos(angle);
        const py = y + HEX_SIZE * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isMain ? 3 : 2;
    ctx.stroke();

    // Icon thành trì
    ctx.fillStyle = '#ffffff';
    ctx.font = `${HEX_SIZE * (isMain ? 0.5 : 0.4)}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isMain ? '🏰' : '🏯', x, y - HEX_SIZE * 0.1);

    // Thanh HP
    const barW = HEX_SIZE * 0.9;
    const barH = 5;
    const barX = x - barW / 2;
    const barY = y + HEX_SIZE * 0.5;
    const hpRatio = castle.hp / castle.maxHp;
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = hpRatio > 0.5 ? '#2ecc71' : hpRatio > 0.25 ? '#f39c12' : '#e74c3c';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
}

function drawUnit(unit) {
    const { x, y } = getHexCenter(unit.row, unit.col);
    const color = unit.player === 1 ? '#e74c3c' : '#3498db';
    const size = HEX_SIZE * 0.4;

    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = unit.moved ? '#888888' : color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${HEX_SIZE * 0.28}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`P${unit.player}`, x, y);

    const barW = HEX_SIZE * 0.9;
    const barH = 4;
    const barX = x - barW / 2;
    const barY = y + size + 4;
    const hpRatio = unit.hp / unit.maxHp;
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = hpRatio > 0.5 ? '#2ecc71' : hpRatio > 0.25 ? '#f39c12' : '#e74c3c';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
}

function drawMap() {
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            const { x, y } = getHexCenter(row, col);
            const color = TERRAIN_TYPES[mapData[row][col]].color;
            const isSelected = selectedHex && selectedHex.row === row && selectedHex.col === col;
            const isReachable = reachableHexes.some(h => h.row === row && h.col === col);
            const isAttackable = attackableUnits.some(u => u.row === row && u.col === col);
            drawHex(x, y, color, isSelected, isReachable, isAttackable);
        }
    }
}

function drawInfo() {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(canvas.width - 180, 10, 170, 44, 8);
    ctx.fill();

    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (aiThinking) {
        ctx.fillStyle = '#f39c12';
        ctx.fillText('AI đang suy nghĩ...', canvas.width - 95, 32);
    } else if (gameMode === 'online' && !isMyTurn) {
        ctx.fillStyle = '#aaaaaa';
        ctx.fillText('Đợi đối thủ...', canvas.width - 95, 32);
    } else {
        ctx.fillStyle = currentPlayer === 1 ? '#e74c3c' : '#3498db';
        ctx.fillText(`Lượt: Player ${currentPlayer}`, canvas.width - 95, 32);
    }

    if (!selectedHex) return;

    const terrain = TERRAIN_TYPES[mapData[selectedHex.row][selectedHex.col]];
    const unitOnHex = units.find(u => u.row === selectedHex.row && u.col === selectedHex.col);
    const castleOnHex = castles.find(c => c.row === selectedHex.row && c.col === selectedHex.col);
    const smallCastleOnHex = smallCastles.find(c => c.row === selectedHex.row && c.col === selectedHex.col);
    const { y } = getHexCenter(selectedHex.row, selectedHex.col);

    const panelW = 220;
    const panelH = 90;
    const panelX = 10;
    const panelY = y < canvas.height / 2 ? canvas.height - panelH - 10 : 10;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`Địa hình: ${terrain.label}`, panelX + 10, panelY + 28);

    ctx.fillStyle = '#aaaaaa';
    ctx.font = '12px Arial';
    ctx.fillText(`Vị trí: hàng ${selectedHex.row + 1}, cột ${selectedHex.col + 1}`, panelX + 10, panelY + 48);

    if (unitOnHex) {
        ctx.fillStyle = unitOnHex.player === 1 ? '#e74c3c' : '#3498db';
        ctx.font = 'bold 12px Arial';
        ctx.fillText(`Quân Player ${unitOnHex.player} | HP: ${unitOnHex.hp}/${unitOnHex.maxHp}`, panelX + 10, panelY + 70);
    } else if (castleOnHex) {
        ctx.fillStyle = castleOnHex.player === 1 ? '#e74c3c' : '#3498db';
        ctx.font = 'bold 12px Arial';
        ctx.fillText(`🏰 Thành trì chính P${castleOnHex.player} | HP: ${castleOnHex.hp}/${castleOnHex.maxHp}`, panelX + 10, panelY + 70);
    } else if (smallCastleOnHex) {
        const owner = smallCastleOnHex.player === 0 ? 'Trung lập' : `Player ${smallCastleOnHex.player}`;
        ctx.fillStyle = '#f39c12';
        ctx.font = 'bold 12px Arial';
        ctx.fillText(`🏯 Thành trì nhỏ (${owner}) | HP: ${smallCastleOnHex.hp}/${smallCastleOnHex.maxHp}`, panelX + 10, panelY + 70);
    }
}

function drawEndTurnButton() {
    const btnW = 140;
    const btnH = 38;
    const btnX = canvas.width - btnW - 10;
    const btnY = canvas.height - btnH - 10;

    const disabled = aiThinking || (gameMode === 'online' && !isMyTurn);
    ctx.fillStyle = disabled ? 'rgba(100,100,100,0.6)' : 'rgba(46,204,113,0.85)';
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Kết thúc lượt', btnX + btnW / 2, btnY + btnH / 2);
}

function drawGameOver() {
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const isPlayerWin = winner === myPlayerNumber || (gameMode === 'ai' && winner === 1);
    ctx.fillStyle = isPlayerWin ? '#e74c3c' : '#3498db';
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
        isPlayerWin ? 'Bạn thắng! 🎉' : (gameMode === 'ai' ? 'AI thắng! 🤖' : 'Đối thủ thắng! 😢'),
        canvas.width / 2, canvas.height / 2 - 30
    );

    ctx.fillStyle = '#2ecc71';
    ctx.beginPath();
    ctx.roundRect(canvas.width / 2 - 80, canvas.height / 2 + 30, 160, 44, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px Arial';
    ctx.fillText('Chơi lại', canvas.width / 2, canvas.height / 2 + 52);
}

// =====================
// XỬ LÝ CLICK
// =====================
function getClickedHex(mouseX, mouseY) {
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            const { x, y } = getHexCenter(row, col);
            const dx = mouseX - x;
            const dy = mouseY - y;
            if (Math.sqrt(dx * dx + dy * dy) < HEX_SIZE * 0.95) {
                return { row, col };
            }
        }
    }
    return null;
}

canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    if (gameOver) {
        const btnX = canvas.width / 2 - 80;
        const btnY = canvas.height / 2 + 30;
        if (mouseX >= btnX && mouseX <= btnX + 160 && mouseY >= btnY && mouseY <= btnY + 44) {
            location.reload();
        }
        return;
    }

    if (gameMode === 'ai' && (aiThinking || currentPlayer === 2)) return;
    if (gameMode === 'online' && !isMyTurn) return;

    const btnW = 140, btnH = 38;
    const btnX = canvas.width - btnW - 10;
    const btnY = canvas.height - btnH - 10;
    if (mouseX >= btnX && mouseX <= btnX + btnW && mouseY >= btnY && mouseY <= btnY + btnH) {
        if (gameMode === 'ai') {
            currentPlayer = 2;
            units.forEach(u => { u.moved = false; u.attacked = false; });
            selectedUnit = null;
            selectedHex = null;
            reachableHexes = [];
            attackableUnits = [];
            doAITurn();
        } else if (gameMode === 'online') {
            isMyTurn = false;
            units.forEach(u => { u.moved = false; u.attacked = false; });
            selectedUnit = null;
            selectedHex = null;
            reachableHexes = [];
            attackableUnits = [];
            socket.emit('playerMove', { endTurn: true });
        }
        return;
    }

    const clicked = getClickedHex(mouseX, mouseY);
    if (!clicked) return;

    const clickedUnit = units.find(u => u.row === clicked.row && u.col === clicked.col);

    if (selectedUnit && !selectedUnit.attacked) {
        const target = attackableUnits.find(u => u.row === clicked.row && u.col === clicked.col);
        if (target) {
            performAttack(selectedUnit, target);
            return;
        }
    }

    if (selectedUnit && !selectedUnit.moved) {
        if (reachableHexes.some(h => h.row === clicked.row && h.col === clicked.col)) {
            selectedUnit.row = clicked.row;
            selectedUnit.col = clicked.col;
            selectedUnit.moved = true;
            selectedHex = clicked;
            attackableUnits = getAttackableUnits(selectedUnit);
            reachableHexes = [];

            if (gameMode === 'online') {
                socket.emit('playerMove', {
                    unitId: selectedUnit.id,
                    toRow: clicked.row,
                    toCol: clicked.col
                });
            }
            return;
        }
    }

    const myUnit = gameMode === 'online' ? myPlayerNumber : currentPlayer;
    if (clickedUnit && clickedUnit.player === myUnit && !clickedUnit.moved) {
        selectedUnit = clickedUnit;
        selectedHex = clicked;
        reachableHexes = getReachableHexes(clickedUnit);
        attackableUnits = getAttackableUnits(clickedUnit);
        return;
    }

    selectedUnit = null;
    selectedHex = clicked;
    reachableHexes = [];
    attackableUnits = [];
});

// =====================
// VÒNG LẶP GAME CHÍNH
// =====================
function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    castles.forEach(c => drawCastle(c, true));
    smallCastles.forEach(c => drawCastle(c, false));
    units.forEach(drawUnit);
    drawInfo();
    if (!gameOver) drawEndTurnButton();
    if (gameOver) drawGameOver();
    requestAnimationFrame(gameLoop);
}

gameLoop();