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
    PLAINS:  { color: '#5a8a3c', label: 'Đồng bằng', walkable: true },
    FOREST:  { color: '#2d5a1b', label: 'Rừng',       walkable: false },
    MOUNTAIN:{ color: '#8a7a6a', label: 'Núi',         walkable: false },
    WATER:   { color: '#2a6a9a', label: 'Biển',        walkable: false },
    DESERT:  { color: '#c8a84b', label: 'Sa mạc',      walkable: false },
};

function randomTerrain() {
    const rand = Math.random();
    if (rand < 0.30) return 'PLAINS';
    if (rand < 0.48) return 'FOREST';
    if (rand < 0.60) return 'MOUNTAIN';
    if (rand < 0.80) return 'WATER';
    return 'DESERT';
}

const mapData = [];
for (let row = 0; row < GRID_ROWS; row++) {
    mapData[row] = [];
    for (let col = 0; col < GRID_COLS; col++) {
        mapData[row][col] = randomTerrain();
    }
}

// Đảm bảo ô spawn của P1 và P2 là đồng bằng
mapData[0][0] = 'PLAINS';
mapData[GRID_ROWS - 1][GRID_COLS - 1] = 'PLAINS';

// =====================
// UNIT DATA
// =====================
const units = [
    { id: 1, player: 1, row: 0, col: 0, hp: 10, maxHp: 10, moveRange: 2, moved: false },
    { id: 2, player: 2, row: GRID_ROWS - 1, col: GRID_COLS - 1, hp: 10, maxHp: 10, moveRange: 2, moved: false },
];

// =====================
// GAME STATE
// =====================
let currentPlayer = 1;
let selectedUnit = null;
let selectedHex = null;
let reachableHexes = [];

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

// =====================
// LẤY CÁC Ô HÀNG XÓM
// =====================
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

// =====================
// TÍNH CÁC Ô ĐI ĐƯỢC (BFS)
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

            if (!visited.has(key) && TERRAIN_TYPES[terrain].walkable && !hasUnit) {
                visited.add(key);
                queue.push({ row: neighbor.row, col: neighbor.col, steps: steps + 1 });
            }
        }
    }
    return reachable;
}

// =====================
// VẼ 1 Ô HEX
// =====================
function drawHex(x, y, color, isSelected, isReachable) {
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
// VẼ UNIT
// =====================
function drawUnit(unit) {
    const { x, y } = getHexCenter(unit.row, unit.col);
    const color = unit.player === 1 ? '#e74c3c' : '#3498db';
    const size = HEX_SIZE * 0.45;

    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = unit.moved ? '#888888' : color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${HEX_SIZE * 0.3}px Arial`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`P${unit.player}`, x, y);

    // Thanh HP
    const barW = HEX_SIZE * 0.9;
    const barH = 5;
    const barX = x - barW / 2;
    const barY = y + size + 4;
    const hpRatio = unit.hp / unit.maxHp;
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = hpRatio > 0.5 ? '#2ecc71' : hpRatio > 0.25 ? '#f39c12' : '#e74c3c';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
}

// =====================
// VẼ TOÀN BỘ MAP
// =====================
function drawMap() {
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            const { x, y } = getHexCenter(row, col);
            const color = TERRAIN_TYPES[mapData[row][col]].color;
            const isSelected = selectedHex && selectedHex.row === row && selectedHex.col === col;
            const isReachable = reachableHexes.some(h => h.row === row && h.col === col);
            drawHex(x, y, color, isSelected, isReachable);
        }
    }
}

// =====================
// VẼ THÔNG TIN
// =====================
function drawInfo() {
    // Panel lượt chơi góc trên phải
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(canvas.width - 160, 10, 150, 44, 8);
    ctx.fill();

    ctx.fillStyle = currentPlayer === 1 ? '#e74c3c' : '#3498db';
    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Lượt: Player ${currentPlayer}`, canvas.width - 85, 32);

    // Panel thông tin ô được chọn
    if (!selectedHex) return;

    const terrain = TERRAIN_TYPES[mapData[selectedHex.row][selectedHex.col]];
    const unitOnHex = units.find(u => u.row === selectedHex.row && u.col === selectedHex.col);
    const { y } = getHexCenter(selectedHex.row, selectedHex.col);

    const panelW = 220;
    const panelH = unitOnHex ? 90 : 70;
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
    }
}

// =====================
// VẼ NÚT KẾT THÚC LƯỢT
// =====================
function drawEndTurnButton() {
    const btnW = 140;
    const btnH = 38;
    const btnX = canvas.width - btnW - 10;
    const btnY = canvas.height - btnH - 10;

    ctx.fillStyle = 'rgba(46,204,113,0.85)';
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Kết thúc lượt', btnX + btnW / 2, btnY + btnH / 2);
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

    // Kiểm tra click nút kết thúc lượt
    const btnW = 140, btnH = 38;
    const btnX = canvas.width - btnW - 10;
    const btnY = canvas.height - btnH - 10;
    if (mouseX >= btnX && mouseX <= btnX + btnW && mouseY >= btnY && mouseY <= btnY + btnH) {
        // Đổi lượt
        currentPlayer = currentPlayer === 1 ? 2 : 1;
        units.forEach(u => u.moved = false);
        selectedUnit = null;
        selectedHex = null;
        reachableHexes = [];
        return;
    }

    const clicked = getClickedHex(mouseX, mouseY);
    if (!clicked) return;

    const clickedUnit = units.find(u => u.row === clicked.row && u.col === clicked.col);

    // Nếu đang có unit được chọn và click vào ô di chuyển được
    if (selectedUnit && reachableHexes.some(h => h.row === clicked.row && h.col === clicked.col)) {
        selectedUnit.row = clicked.row;
        selectedUnit.col = clicked.col;
        selectedUnit.moved = true;
        selectedHex = clicked;
        selectedUnit = null;
        reachableHexes = [];
        return;
    }

    // Nếu click vào unit của mình và chưa di chuyển
    if (clickedUnit && clickedUnit.player === currentPlayer && !clickedUnit.moved) {
        selectedUnit = clickedUnit;
        selectedHex = clicked;
        reachableHexes = getReachableHexes(clickedUnit);
        return;
    }

    // Click vào ô khác
    selectedUnit = null;
    selectedHex = clicked;
    reachableHexes = [];
});

// =====================
// VÒNG LẶP GAME CHÍNH
// =====================
function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    units.forEach(drawUnit);
    drawInfo();
    drawEndTurnButton();
    requestAnimationFrame(gameLoop);
}

gameLoop();