// =====================
// SOCKET.IO - MULTIPLAYER
// =====================
const socket = io('http://localhost:3000');
const gameMode = localStorage.getItem('gameMode') || 'ai';
const playerData = JSON.parse(localStorage.getItem('player'));
const playerFaction = localStorage.getItem('faction') || 'ROYAL';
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

// Màu sắc Polytopia style - sặc sỡ hơn
const TERRAIN_TYPES = {
    PLAINS:   { color: '#6ab04c', label: 'Đồng bằng', walkable: true },
    FOREST:   { color: '#27ae60', label: 'Rừng',       walkable: false },
    MOUNTAIN: { color: '#95a5a6', label: 'Núi',         walkable: false },
    WATER:    { color: '#74b9ff', label: 'Biển',        walkable: false },
    DESERT:   { color: '#f9ca24', label: 'Sa mạc',      walkable: false },
};

const RESOURCE_TYPES = {
    GOLD:  { icon: '💰', label: 'Vàng',       color: '#f1c40f' },
    WOOD:  { icon: '🌳', label: 'Gỗ',         color: '#27ae60' },
    STONE: { icon: '🗿', label: 'Đá',         color: '#95a5a6' },
    FOOD:  { icon: '🌾', label: 'Lương thực', color: '#e67e22' },
    FISH:  { icon: '🐟', label: 'Cá',         color: '#3498db' },
};

const UNIT_TYPES = {
    FARMER:     { label: 'Nông dân',     icon: '👨‍🌾', hp: 5,  attack: 1,  range: 1, moveRange: 2, cost: 5,  canCollect: true,  faction: null },
    SWORDSMAN:  { label: 'Lính bộ binh', icon: '⚔️',  hp: 15, attack: 5,  range: 1, moveRange: 2, cost: 15, canCollect: false, faction: 'ROYAL' },
    SPEARMAN:   { label: 'Lính giáo',    icon: '🪖',  hp: 10, attack: 5,  range: 1, moveRange: 2, cost: 10, canCollect: false, faction: 'ROYAL', bonusVsCavalry: 2 },
    CAVALRY:    { label: 'Kỵ binh',      icon: '🐴',  hp: 20, attack: 6,  range: 1, moveRange: 3, cost: 30, canCollect: false, faction: 'ROYAL' },
    HUNTER:     { label: 'Thợ săn',      icon: '🏹',  hp: 10, attack: 15, range: 1, moveRange: 2, cost: 20, canCollect: false, faction: 'NATURE' },
    WITCH:      { label: 'Phù Thủy',     icon: '🧙',  hp: 10, attack: 0,  range: 1, moveRange: 2, cost: 20, canCollect: false, faction: 'NATURE', canSummon: true },
    ARCHER:     { label: 'Cung thủ',     icon: '🎯',  hp: 15, attack: 20, range: 2, moveRange: 2, cost: 25, canCollect: false, faction: 'NATURE' },
    DRUID:      { label: 'Druid',         icon: '🌿',  hp: 10, attack: 0,  range: 1, moveRange: 2, cost: 10, canCollect: false, faction: 'NATURE', canHeal: true },
    GIANT_TREE: { label: 'Cây khổng lồ', icon: '🌲',  hp: 50, attack: 20, range: 1, moveRange: 1, cost: 50, canCollect: false, faction: 'NATURE' },
    ELEPHANT:   { label: 'Voi',          icon: '🐘',  hp: 50, attack: 20, range: 1, moveRange: 3, cost: 0,  canCollect: false, faction: 'NATURE', isWild: true },
    BOAR:       { label: 'Lợn Rừng',     icon: '🐗',  hp: 20, attack: 15, range: 1, moveRange: 2, cost: 0,  canCollect: false, faction: 'NATURE', isWild: true },
    WOLF:       { label: 'Sói',           icon: '🐺',  hp: 10, attack: 7,  range: 1, moveRange: 2, cost: 0,  canCollect: false, faction: 'NATURE', isWild: true },
    DEER:       { label: 'Nai',           icon: '🦌',  hp: 10, attack: 5,  range: 1, moveRange: 2, cost: 0,  canCollect: false, faction: 'NATURE', isWild: true },
};

function getRecruitableUnits(faction) {
    return Object.entries(UNIT_TYPES).filter(([_, info]) =>
        !info.isWild && (info.faction === null || info.faction === faction)
    );
}

const FACTIONS = {
    ROYAL:  { label: 'Tộc Hoàng Gia',   icon: '👑', color1: '#e74c3c', color2: '#c0392b' },
    NATURE: { label: 'Tộc Thiên Nhiên', icon: '🌿', color1: '#2ecc71', color2: '#27ae60' },
};

function getRecruitMenuDimensions(faction) {
    const recruitableUnits = getRecruitableUnits(faction);
    const hasShieldBtn = faction === 'ROYAL' && selectedUnit &&
        selectedUnit.player === recruitCastle.player && !selectedUnit.shield;
    const menuW = 280;
    const menuH = 50 + recruitableUnits.length * 44 + (hasShieldBtn ? 50 : 0);
    const menuX = canvas.width / 2 - menuW / 2;
    const menuY = canvas.height / 2 - menuH / 2;
    return { menuW, menuH, menuX, menuY, recruitableUnits, hasShieldBtn };
}

const hexW = Math.sqrt(3) * HEX_SIZE;
const hexH = 2 * HEX_SIZE;
const totalW = hexW * GRID_COLS + hexW * 0.5;
const totalH = hexH * 0.75 * GRID_ROWS + hexH * 0.25;
const startX = (canvas.width - totalW) / 2 + hexW / 2;
const startY = (canvas.height - totalH) / 2 + hexH / 2;

function getHexCenter(row, col) {
    const offset = (row % 2 === 1) ? hexW / 2 : 0;
    return { x: startX + col * hexW + offset, y: startY + row * hexH * 0.75 };
}

function getNeighbors(row, col) {
    const neighbors = [];
    const isOdd = row % 2 === 1;
    const dirs = isOdd
        ? [[-1,0],[-1,1],[0,1],[1,1],[1,0],[0,-1]]
        : [[-1,-1],[-1,0],[0,1],[1,0],[1,-1],[0,-1]];
    for (const [dr, dc] of dirs) {
        const nr = row + dr, nc = col + dc;
        if (nr >= 0 && nr < GRID_ROWS && nc >= 0 && nc < GRID_COLS)
            neighbors.push({ row: nr, col: nc });
    }
    return neighbors;
}

function hexDistance(r1, c1, r2, c2) {
    const tocube = (r, c) => { const x = c-(r-(r&1))/2, z=r, y=-x-z; return {x,y,z}; };
    const a = tocube(r1,c1), b = tocube(r2,c2);
    return Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y), Math.abs(a.z-b.z));
}

// =====================
// ANIMATION SYSTEM
// =====================
const animations = [];
const floatingTexts = [];

function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, opacity: 1, vy: -1.5, life: 60 });
}

function addAnimation(type, data) {
    animations.push({ type, ...data, progress: 0, duration: 20 });
}

function updateAnimations() {
    // Update floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
        const ft = floatingTexts[i];
        ft.y += ft.vy;
        ft.life--;
        ft.opacity = ft.life / 60;
        if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    // Update animations
    for (let i = animations.length - 1; i >= 0; i--) {
        animations[i].progress++;
        if (animations[i].progress >= animations[i].duration) animations.splice(i, 1);
    }
}

function drawFloatingTexts() {
    floatingTexts.forEach(ft => {
        ctx.save();
        ctx.globalAlpha = ft.opacity;
        ctx.font = 'bold 16px Arial';
        ctx.fillStyle = ft.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 3;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
    });
}

// Unit animation state
const unitAnimations = {}; // unitId -> { fromX, fromY, toX, toY, progress, duration }

function animateUnitMove(unit, fromRow, fromCol, toRow, toCol) {
    const from = getHexCenter(fromRow, fromCol);
    const to = getHexCenter(toRow, toCol);
    unitAnimations[unit.id] = {
        fromX: from.x, fromY: from.y,
        toX: to.x, toY: to.y,
        progress: 0, duration: 15
    };
}

function getUnitDisplayPos(unit) {
    const anim = unitAnimations[unit.id];
    if (!anim) return getHexCenter(unit.row, unit.col);
    const t = anim.progress / anim.duration;
    const ease = t < 0.5 ? 2*t*t : -1+(4-2*t)*t; // ease in-out
    return {
        x: anim.fromX + (anim.toX - anim.fromX) * ease,
        y: anim.fromY + (anim.toY - anim.fromY) * ease
    };
}

function updateUnitAnimations() {
    for (const id in unitAnimations) {
        unitAnimations[id].progress++;
        if (unitAnimations[id].progress >= unitAnimations[id].duration) {
            delete unitAnimations[id];
        }
    }
}

// =====================
// TẠO MAP
// =====================
function generateMap() {
    const mapData = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        mapData[row] = [];
        for (let col = 0; col < GRID_COLS; col++) mapData[row][col] = 'PLAINS';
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
                for (let j = neighbors.length-1; j > 0; j--) {
                    const k = Math.floor(Math.random()*(j+1));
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
    for (let row = 0; row < GRID_ROWS; row++)
        for (let col = 0; col < GRID_COLS; col++)
            if (mapData[row][col] === 'PLAINS') plains.push({ row, col });
    let maxDist = 0, spawn1 = { row:0, col:0 }, spawn2 = { row:GRID_ROWS-1, col:GRID_COLS-1 };
    const samples = plains.length > 50 ? plains.sort(() => Math.random()-0.5).slice(0,50) : plains;
    for (let i = 0; i < samples.length; i++)
        for (let j = i+1; j < samples.length; j++) {
            const dist = hexDistance(samples[i].row, samples[i].col, samples[j].row, samples[j].col);
            if (dist > maxDist) { maxDist = dist; spawn1 = samples[i]; spawn2 = samples[j]; }
        }
    const clearZone = (row, col) => {
        for (let r = Math.max(0,row-3); r <= Math.min(GRID_ROWS-1,row+3); r++)
            for (let c = Math.max(0,col-3); c <= Math.min(GRID_COLS-1,col+3); c++)
                if (hexDistance(row,col,r,c) <= 3) mapData[r][c] = 'PLAINS';
        mapData[row][col] = 'PLAINS';
    };
    clearZone(spawn1.row, spawn1.col);
    clearZone(spawn2.row, spawn2.col);
    return { spawn1, spawn2 };
}

const mapData = generateMap();
const { spawn1, spawn2 } = findSpawnPoints(mapData);

const resources = [];
function placeResources() {
    const resourceRules = [
        { type: 'GOLD',  terrain: 'PLAINS',   count: 3 },
        { type: 'WOOD',  terrain: 'FOREST',   count: 3 },
        { type: 'STONE', terrain: 'MOUNTAIN', count: 3 },
        { type: 'FOOD',  terrain: 'PLAINS',   count: 3 },
        { type: 'FISH',  terrain: 'WATER',    count: 3 },
    ];
    for (const { type, terrain, count } of resourceRules) {
        let placed = 0, attempts = 0;
        while (placed < count && attempts < 100) {
            attempts++;
            const row = Math.floor(Math.random()*GRID_ROWS);
            const col = Math.floor(Math.random()*GRID_COLS);
            if (mapData[row][col] !== terrain) continue;
            if (hexDistance(row,col,spawn1.row,spawn1.col) < 2) continue;
            if (hexDistance(row,col,spawn2.row,spawn2.col) < 2) continue;
            if (resources.some(r => r.row===row && r.col===col)) continue;
            resources.push({ type, row, col, amount: 10 });
            placed++;
        }
    }
}
placeResources();

const castles = [
    { id:1, player:1, row:spawn1.row, col:spawn1.col, hp:100, maxHp:100 },
    { id:2, player:2, row:spawn2.row, col:spawn2.col, hp:100, maxHp:100 },
];

const smallCastles = [];
function placeSmallCastles() {
    const plains = [];
    for (let row = 0; row < GRID_ROWS; row++)
        for (let col = 0; col < GRID_COLS; col++)
            if (mapData[row][col]==='PLAINS' && hexDistance(row,col,spawn1.row,spawn1.col)>3 && hexDistance(row,col,spawn2.row,spawn2.col)>3)
                plains.push({ row, col });
    plains.sort(() => Math.random()-0.5);
    const selected = [];
    for (const p of plains) {
        if (selected.every(s => hexDistance(p.row,p.col,s.row,s.col) >= 3)) {
            selected.push(p);
            if (selected.length === 4) break;
        }
    }
    selected.forEach((pos,idx) => smallCastles.push({ id:idx+1, player:0, row:pos.row, col:pos.col, hp:50, maxHp:50 }));
}
placeSmallCastles();

let unitIdCounter = 3;
function findSafeSpawn(row, col) {
    const neighbors = getNeighbors(row, col);
    for (const n of neighbors)
        if (mapData[n.row][n.col]==='PLAINS' && !castles.some(c=>c.row===n.row&&c.col===n.col) && !smallCastles.some(c=>c.row===n.row&&c.col===n.col))
            return n;
    return { row, col };
}

const safeSpawn1 = findSafeSpawn(spawn1.row, spawn1.col);
const safeSpawn2 = findSafeSpawn(spawn2.row, spawn2.col);
const startUnitType1 = playerFaction === 'ROYAL' ? 'SWORDSMAN' : 'HUNTER';
const startUnitType2 = 'SWORDSMAN';

const units = [
    { id:1, player:1, type:startUnitType1, row:safeSpawn1.row, col:safeSpawn1.col, hp:UNIT_TYPES[startUnitType1].hp, maxHp:UNIT_TYPES[startUnitType1].hp, attack:UNIT_TYPES[startUnitType1].attack, range:UNIT_TYPES[startUnitType1].range, moveRange:UNIT_TYPES[startUnitType1].moveRange, moved:false, attacked:false, canCollect:UNIT_TYPES[startUnitType1].canCollect, shield:null },
    { id:2, player:2, type:startUnitType2, row:safeSpawn2.row, col:safeSpawn2.col, hp:UNIT_TYPES[startUnitType2].hp, maxHp:UNIT_TYPES[startUnitType2].hp, attack:UNIT_TYPES[startUnitType2].attack, range:UNIT_TYPES[startUnitType2].range, moveRange:UNIT_TYPES[startUnitType2].moveRange, moved:false, attacked:false, canCollect:false, shield:null },
];

const playerFactions = { 1: playerFaction, 2: 'ROYAL' };
const playerResources = {
    1: { GOLD:20, WOOD:0, STONE:0, FOOD:0, FISH:0 },
    2: { GOLD:20, WOOD:0, STONE:0, FOOD:0, FISH:0 },
};

const EVOLUTION_TREE = {
    CASTLE:       { label:'Thành Trì',    icon:'🏰', nodes:[
        { id:'castle_1',   label:'+50 HP thành trì',        cost:{GOLD:10,STONE:5} },
        { id:'castle_2',   label:'+100 HP thành trì',       cost:{GOLD:20,STONE:10}, requires:'castle_1' },
    ]},
    HARVEST:      { label:'Khai Thác',   icon:'⚡', nodes:[
        { id:'harvest_1',  label:'Thu 2 tài nguyên/lượt',   cost:{GOLD:5,WOOD:5} },
        { id:'harvest_2',  label:'Thu 3 tài nguyên/lượt',   cost:{GOLD:10,WOOD:10}, requires:'harvest_1' },
    ]},
    TERRAIN:      { label:'Địa Hình',    icon:'🗺️', nodes:[
        { id:'terrain_forest',   label:'Mở khóa Rừng',  cost:{WOOD:10,GOLD:5} },
        { id:'terrain_mountain', label:'Mở khóa Núi',   cost:{STONE:10,GOLD:5} },
        { id:'terrain_water',    label:'Mở khóa Biển',  cost:{FISH:10,GOLD:5} },
    ]},
    UNIT_UPGRADE: { label:'Nâng Cấp Quân', icon:'💪', nodes:[
        { id:'upgrade_atk', label:'+3 ATK tất cả unit', cost:{GOLD:10,FOOD:5} },
        { id:'upgrade_hp',  label:'+5 HP tất cả unit',  cost:{GOLD:15,FOOD:10}, requires:'upgrade_atk' },
    ]},
    UNLOCK_UNIT:  { label:'Mở Khóa Unit', icon:'⚔️', nodes:[
        { id:'unlock_unit', label:'Mở khóa unit đặc biệt', cost:{GOLD:15,WOOD:10} },
    ]},
};

const playerEvolution = {
    1: { unlocked: new Set(), harvestRate:1, terrainUnlocked: new Set(['PLAINS']) },
    2: { unlocked: new Set(), harvestRate:1, terrainUnlocked: new Set(['PLAINS']) },
};

let showEvolutionMenu = false;
let currentPlayer = 1;
let selectedUnit = null;
let selectedHex = null;
let reachableHexes = [];
let attackableUnits = [];
let gameOver = false;
let winner = null;
let aiThinking = false;
let showRecruitMenu = false;
let recruitCastle = null;

const visibleHexes = new Set();
function updateVisibility() {
    visibleHexes.clear();
    const myPlayer = gameMode==='online' ? myPlayerNumber : currentPlayer;
    const addVision = (row, col) => {
        for (let r=0; r<GRID_ROWS; r++)
            for (let c=0; c<GRID_COLS; c++)
                if (hexDistance(row,col,r,c) <= 2) visibleHexes.add(`${r},${c}`);
    };
    units.filter(u=>u.player===myPlayer).forEach(u=>addVision(u.row,u.col));
    castles.filter(c=>c.player===myPlayer).forEach(c=>addVision(c.row,c.col));
    smallCastles.filter(c=>c.player===myPlayer).forEach(c=>addVision(c.row,c.col));
}

if (gameMode === 'online') {
    socket.emit('findGame', { ...playerData, faction: playerFaction });
    socket.on('waiting', (data) => showNotification(data.message, 'info'));
    socket.on('gameStart', (data) => {
        myPlayerNumber = data.playerNumber; isMyTurn = myPlayerNumber === 1; currentPlayer = 1;
        if (data.opponentFaction) playerFactions[myPlayerNumber===1?2:1] = data.opponentFaction;
        for (let row=0; row<GRID_ROWS; row++) for (let col=0; col<GRID_COLS; col++) mapData[row][col] = data.mapData[row][col];
        castles[0].row=data.spawn1.row; castles[0].col=data.spawn1.col;
        castles[1].row=data.spawn2.row; castles[1].col=data.spawn2.col;
        const s1=findSafeSpawn(data.spawn1.row,data.spawn1.col); const s2=findSafeSpawn(data.spawn2.row,data.spawn2.col);
        units[0].row=s1.row; units[0].col=s1.col; units[1].row=s2.row; units[1].col=s2.col;
        showNotification(`Tìm thấy đối thủ: ${data.opponent.username}! Bắt đầu thôi!`, 'success');
    });
    socket.on('opponentMove', (moveData) => {
        if (moveData.endTurn) { currentPlayer=myPlayerNumber; isMyTurn=true; units.forEach(u=>{u.moved=false;u.attacked=false;}); tickShields(); }
        else { const unit=units.find(u=>u.id===moveData.unitId); if(unit){unit.row=moveData.toRow;unit.col=moveData.toCol;unit.moved=true;} }
    });
    socket.on('opponentDisconnected', () => { showNotification('Đối thủ đã thoát! Bạn thắng! 🎉','success'); gameOver=true; winner=myPlayerNumber; });
    socket.on('opponentWon', () => { showNotification('Đối thủ thắng rồi!','error'); gameOver=true; winner=myPlayerNumber===1?2:1; });
}

function tickShields() {
    units.forEach(u => {
        if (u.shield) { u.shield.turnsLeft--; if (u.shield.turnsLeft<=0) { u.shield=null; showNotification('Khiên đã hết hiệu lực!','info'); } }
    });
}

function applyShield(unit) {
    if (playerResources[unit.player].FOOD < 3) { showNotification('Không đủ lương thực! Cần 3 🌾','error'); return false; }
    playerResources[unit.player].FOOD -= 3;
    unit.shield = { hp:5, turnsLeft:3 }; unit.hp+=5; unit.maxHp+=5; unit.moved=true;
    const {x,y} = getHexCenter(unit.row, unit.col);
    addFloatingText(x, y, '🛡️ +5HP', '#f1c40f');
    showNotification('Khiên Hoàng Gia kích hoạt! +5HP + Phản đòn 3 lượt 🛡️','success');
    return true;
}

function summonWildAnimal(witch) {
    const neighbors = getNeighbors(witch.row, witch.col);
    const forestNeighbor = neighbors.find(n=>mapData[n.row][n.col]==='FOREST');
    if (!forestNeighbor) { showNotification('Phù Thủy phải đứng cạnh ô rừng!','error'); return; }
    const rand = Math.random();
    const animalType = rand<0.10?'ELEPHANT':rand<0.30?'BOAR':rand<0.65?'WOLF':'DEER';
    const emptyNeighbor = neighbors.find(n=>(mapData[n.row][n.col]==='PLAINS'||mapData[n.row][n.col]==='FOREST')&&!units.some(u=>u.row===n.row&&u.col===n.col)&&!castles.some(c=>c.row===n.row&&c.col===n.col)&&!smallCastles.some(c=>c.row===n.row&&c.col===n.col));
    if (!emptyNeighbor) { showNotification('Không có ô trống để triệu hồi!','error'); return; }
    const info = UNIT_TYPES[animalType];
    units.push({ id:unitIdCounter++, player:witch.player, type:animalType, row:emptyNeighbor.row, col:emptyNeighbor.col, hp:info.hp, maxHp:info.hp, attack:info.attack, range:info.range, moveRange:info.moveRange, moved:true, attacked:false, canCollect:false, shield:null });
    const {x,y} = getHexCenter(emptyNeighbor.row, emptyNeighbor.col);
    addFloatingText(x, y, `${info.icon} Triệu hồi!`, '#2ecc71');
    witch.moved=true;
    showNotification(`Triệu hồi ${info.label} ${info.icon} thành công!`,'success');
}

function druidHeal(druid) {
    const neighbors = getNeighbors(druid.row, druid.col);
    const allies = units.filter(u=>u.player===druid.player&&u.id!==druid.id&&neighbors.some(n=>n.row===u.row&&n.col===u.col));
    if (allies.length===0) { showNotification('Không có đồng minh kề cạnh!','error'); return; }
    allies.forEach(u=>{
        u.hp=Math.min(u.hp+3,u.maxHp);
        const {x,y}=getHexCenter(u.row,u.col);
        addFloatingText(x,y,'+3 HP','#2ecc71');
    });
    druid.moved=true;
    showNotification(`Druid hồi 3 HP cho ${allies.length} đồng minh! 🌿`,'success');
}

function recruitUnit(type, castle) {
    const info = UNIT_TYPES[type]; const player = castle.player;
    if (playerResources[player].GOLD < info.cost) { showNotification(`Không đủ vàng! Cần ${info.cost} 💰`,'error'); return; }
    const neighbors = getNeighbors(castle.row, castle.col);
    const empty = neighbors.find(n=>mapData[n.row][n.col]==='PLAINS'&&!units.some(u=>u.row===n.row&&u.col===n.col)&&!castles.some(c=>c.row===n.row&&c.col===n.col)&&!smallCastles.some(c=>c.row===n.row&&c.col===n.col));
    if (!empty) { showNotification('Không có ô trống xung quanh thành trì!','error'); return; }
    playerResources[player].GOLD -= info.cost;
    units.push({ id:unitIdCounter++, player, type, row:empty.row, col:empty.col, hp:info.hp, maxHp:info.hp, attack:info.attack, range:info.range, moveRange:info.moveRange, moved:true, attacked:false, canCollect:info.canCollect, shield:null });
    const {x,y}=getHexCenter(empty.row,empty.col);
    addFloatingText(x,y,`${info.icon} Chiêu mộ!`,'#f1c40f');
    showNotification(`Chiêu mộ ${info.label} ${info.icon} thành công!`,'success');
    showRecruitMenu=false; recruitCastle=null;
}

function collectResources(unit) {
    if (!unit.canCollect) return;
    const resource = resources.find(r=>r.row===unit.row&&r.col===unit.col);
    if (resource && resource.amount>0) {
        const rate=playerEvolution[unit.player].harvestRate;
        const collected=Math.min(rate,resource.amount);
        playerResources[unit.player][resource.type]+=collected;
        resource.amount-=collected;
        const {x,y}=getHexCenter(unit.row,unit.col);
        addFloatingText(x,y,`+${collected}${RESOURCE_TYPES[resource.type].icon}`,RESOURCE_TYPES[resource.type].color);
        if (resource.amount<=0) resources.splice(resources.indexOf(resource),1);
    }
}

function getReachableHexes(unit) {
    const reachable=[], visited=new Set();
    const queue=[{row:unit.row,col:unit.col,steps:0}];
    visited.add(`${unit.row},${unit.col}`);
    while (queue.length>0) {
        const {row,col,steps}=queue.shift();
        if (steps>0) reachable.push({row,col});
        if (steps>=unit.moveRange) continue;
        for (const n of getNeighbors(row,col)) {
            const key=`${n.row},${n.col}`;
            const terrain=mapData[n.row][n.col];
            const blocked=units.some(u=>u.row===n.row&&u.col===n.col)||castles.some(c=>c.row===n.row&&c.col===n.col)||smallCastles.some(c=>c.row===n.row&&c.col===n.col);
            const canWalk=unit.canCollect?terrain!=='WATER':TERRAIN_TYPES[terrain].walkable;
            if (!visited.has(key)&&canWalk&&!blocked){visited.add(key);queue.push({row:n.row,col:n.col,steps:steps+1});}
        }
    }
    return reachable;
}

function getAttackableUnits(unit) {
    if (unit.canCollect) return [];
    const result=[];
    for (let r=0; r<GRID_ROWS; r++)
        for (let c=0; c<GRID_COLS; c++) {
            const d=hexDistance(unit.row,unit.col,r,c);
            if (d<=unit.range&&d>0) {
                const eu=units.find(u=>u.player!==unit.player&&u.row===r&&u.col===c);
                const ec=castles.find(ca=>ca.player!==unit.player&&ca.row===r&&ca.col===c);
                const es=smallCastles.find(ca=>ca.player!==unit.player&&ca.row===r&&ca.col===c);
                if (eu) result.push(eu);
                if (ec) result.push(ec);
                if (es) result.push(es);
            }
        }
    return result;
}

function performAttack(attacker, defender) {
    let dmg = attacker.attack;
    if (attacker.type==='SPEARMAN'&&defender.type==='CAVALRY') dmg+=2;
    defender.hp-=dmg;

    // Floating damage text
    const defPos = getHexCenter(defender.row !== undefined ? defender.row : defender.row, defender.col);
    addFloatingText(defPos.x, defPos.y - 10, `-${dmg}`, '#e74c3c');

    if (defender.shield&&!attacker.canCollect) {
        attacker.hp-=dmg;
        const atkPos = getHexCenter(attacker.row, attacker.col);
        addFloatingText(atkPos.x, atkPos.y - 10, `-${dmg} 🛡️`, '#f1c40f');
        if (attacker.hp<=0) { units.splice(units.indexOf(attacker),1); selectedUnit=null; reachableHexes=[]; attackableUnits=[]; }
    }

    attacker.attacked=true; attacker.moved=true;
    const ci=castles.indexOf(defender);
    if (ci!==-1&&defender.hp<=0) { gameOver=true; winner=attacker.player; if(gameMode==='online') socket.emit('gameOver',{winnerPlayerNumber:myPlayerNumber}); }
    const si=smallCastles.indexOf(defender);
    if (si!==-1&&defender.hp<=0) { defender.player=attacker.player; defender.hp=defender.maxHp; showNotification(`Player ${attacker.player} chiếm được thành trì nhỏ! 🏰`,'success'); }
    const ui=units.indexOf(defender);
    if (ui!==-1&&defender.hp<=0) units.splice(ui,1);
    selectedUnit=null; selectedHex=null; reachableHexes=[]; attackableUnits=[];
}

function applyEvolutionEffect(nodeId, player) {
    const evo=playerEvolution[player];
    switch(nodeId) {
        case 'castle_1': castles.filter(c=>c.player===player).forEach(c=>{c.maxHp+=50;c.hp+=50;}); break;
        case 'castle_2': castles.filter(c=>c.player===player).forEach(c=>{c.maxHp+=100;c.hp+=100;}); break;
        case 'harvest_1': evo.harvestRate=2; break;
        case 'harvest_2': evo.harvestRate=3; break;
        case 'terrain_forest': evo.terrainUnlocked.add('FOREST'); TERRAIN_TYPES.FOREST.walkable=true; break;
        case 'terrain_mountain': evo.terrainUnlocked.add('MOUNTAIN'); TERRAIN_TYPES.MOUNTAIN.walkable=true; break;
        case 'terrain_water': evo.terrainUnlocked.add('WATER'); TERRAIN_TYPES.WATER.walkable=true; break;
        case 'upgrade_atk': units.filter(u=>u.player===player).forEach(u=>u.attack+=3); break;
        case 'upgrade_hp': units.filter(u=>u.player===player).forEach(u=>{u.maxHp+=5;u.hp+=5;}); break;
        case 'unlock_unit': showNotification('Đã mở khóa unit đặc biệt! Vào thành trì để chiêu mộ!','success'); break;
    }
}

function doAITurn() {
    if (gameOver) return;
    aiThinking=true;
    setTimeout(() => {
        if (playerResources[2].GOLD>=15) { const ac=castles.find(c=>c.player===2); if(ac) recruitUnit('SWORDSMAN',ac); }
        const aiUnits=units.filter(u=>u.player===2&&!u.moved);
        const pt=units.find(u=>u.player===1)||castles.find(c=>c.player===1);
        for (const au of aiUnits) {
            if (gameOver) break;
            const atk=getAttackableUnits(au);
            if (atk.length>0) { performAttack(au,atk[0]); continue; }
            if (!pt) continue;
            const reach=getReachableHexes(au);
            if (reach.length>0) {
                let best=null,bestD=Infinity;
                for (const h of reach){const d=hexDistance(h.row,h.col,pt.row,pt.col);if(d<bestD){bestD=d;best=h;}}
                if (best) {
                    animateUnitMove(au, au.row, au.col, best.row, best.col);
                    au.row=best.row; au.col=best.col; au.moved=true; collectResources(au);
                }
                const atk2=getAttackableUnits(au);
                if (atk2.length>0) performAttack(au,atk2[0]);
            }
        }
        endAITurn();
    }, 800);
}

function endAITurn() {
    aiThinking=false; currentPlayer=1;
    units.forEach(u=>{u.moved=false;u.attacked=false;});
    tickShields();
    units.filter(u=>u.player===1&&u.canCollect).forEach(u=>collectResources(u));
    selectedUnit=null; selectedHex=null; reachableHexes=[]; attackableUnits=[];
}

// =====================
// VẼ - COLORFUL STYLE
// =====================
function drawHex(x, y, terrain, isSelected, isReachable, isAttackable) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        const angle = (Math.PI/3)*i - Math.PI/6;
        const px = x + HEX_SIZE * Math.cos(angle);
        const py = y + HEX_SIZE * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(x, y-HEX_SIZE*0.2, 0, x, y, HEX_SIZE);
    grad.addColorStop(0, lightenColor(TERRAIN_TYPES[terrain].color, 30));
    grad.addColorStop(1, TERRAIN_TYPES[terrain].color);
    ctx.fillStyle = grad;
    ctx.fill();

    if (isSelected) {
        ctx.strokeStyle='#ffdd00'; ctx.lineWidth=3; ctx.stroke();
        ctx.fillStyle='rgba(255,220,0,0.3)'; ctx.fill();
    } else if (isAttackable) {
        ctx.strokeStyle='#ff4444'; ctx.lineWidth=3; ctx.stroke();
        ctx.fillStyle='rgba(255,68,68,0.3)'; ctx.fill();
    } else if (isReachable) {
        ctx.strokeStyle='#00ff88'; ctx.lineWidth=2.5; ctx.stroke();
        ctx.fillStyle='rgba(0,255,136,0.25)'; ctx.fill();
    } else {
        ctx.strokeStyle='rgba(255,255,255,0.2)'; ctx.lineWidth=1; ctx.stroke();
    }
}

function lightenColor(hex, amount) {
    const num = parseInt(hex.replace('#',''), 16);
    const r = Math.min(255, (num >> 16) + amount);
    const g = Math.min(255, ((num >> 8) & 0xFF) + amount);
    const b = Math.min(255, (num & 0xFF) + amount);
    return `rgb(${r},${g},${b})`;
}

function drawMap() {
    updateVisibility();
    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            const {x, y} = getHexCenter(row, col);
            if (!visibleHexes.has(`${row},${col}`)) {
                // Vẽ ô tối
                ctx.beginPath();
                for (let i = 0; i < 6; i++) {
                    const angle = (Math.PI/3)*i - Math.PI/6;
                    const px = x + HEX_SIZE * Math.cos(angle);
                    const py = y + HEX_SIZE * Math.sin(angle);
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.fillStyle = '#0a0a15';
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.04)';
                ctx.lineWidth = 1;
                ctx.stroke();
                continue;
            }
            const terrain = mapData[row][col];
            const isSel = selectedHex && selectedHex.row === row && selectedHex.col === col;
            const isReach = reachableHexes.some(h => h.row === row && h.col === col);
            const isAtk = attackableUnits.some(u => u.row === row && u.col === col);
            drawHex(x, y, mapData[row][col], isSel, isReach, isAtk);
        }
    }
}

function drawResource(r) {
    const {x,y}=getHexCenter(r.row,r.col), info=RESOURCE_TYPES[r.type];
    // Shadow
    ctx.shadowColor='rgba(0,0,0,0.3)';
    ctx.shadowBlur=4;
    ctx.font=`${HEX_SIZE*0.42}px Arial`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(info.icon,x,y-HEX_SIZE*0.1);
    ctx.shadowBlur=0;
    // Amount badge
    ctx.fillStyle='rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(x-12,y+HEX_SIZE*0.2,24,14,4);
    ctx.fill();
    ctx.fillStyle='#ffffff';
    ctx.font=`bold ${HEX_SIZE*0.22}px Arial`;
    ctx.fillText(`x${r.amount}`,x,y+HEX_SIZE*0.28);
}

function drawCastle(castle, isMain) {
    const {x,y}=getHexCenter(castle.row,castle.col);
    const faction=castle.player>0?playerFactions[castle.player]:null;
    let baseColor=castle.player===0?'#636e72':faction==='NATURE'?'#00b894':'#d63031';

    // Hex background với gradient
    ctx.beginPath();
    for (let i=0;i<6;i++){const a=(Math.PI/3)*i-Math.PI/6;const px=x+HEX_SIZE*Math.cos(a),py=y+HEX_SIZE*Math.sin(a);if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);}
    ctx.closePath();
    const grad=ctx.createRadialGradient(x,y-HEX_SIZE*0.2,0,x,y,HEX_SIZE);
    grad.addColorStop(0,lightenColor(baseColor,40));
    grad.addColorStop(1,baseColor);
    ctx.fillStyle=grad; ctx.fill();

    // Viền sáng
    ctx.strokeStyle=isMain?'#ffffff':'rgba(255,255,255,0.6)';
    ctx.lineWidth=isMain?3:2; ctx.stroke();

    // Icon
    ctx.shadowColor='rgba(0,0,0,0.5)'; ctx.shadowBlur=6;
    ctx.font=`${HEX_SIZE*(isMain?0.52:0.42)}px Arial`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(isMain?'🏰':'🏯',x,y-HEX_SIZE*0.1);
    ctx.shadowBlur=0;

    // HP bar
    const bW=HEX_SIZE*0.9,bH=6,bX=x-bW/2,bY=y+HEX_SIZE*0.48;
    ctx.fillStyle='rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.roundRect(bX,bY,bW,bH,3); ctx.fill();
    const r=castle.hp/castle.maxHp;
    const hpColor=r>0.5?'#00b894':r>0.25?'#fdcb6e':'#d63031';
    ctx.fillStyle=hpColor; ctx.beginPath(); ctx.roundRect(bX,bY,bW*r,bH,3); ctx.fill();
}

function drawUnit(unit) {
    const pos = getUnitDisplayPos(unit);
    const {x,y} = pos;
    const faction=playerFactions[unit.player];
    const baseColor=faction==='NATURE'?'#00b894':unit.player===1?'#d63031':'#0984e3';
    const size=HEX_SIZE*0.42;
    const info=UNIT_TYPES[unit.type];

    // Shadow
    ctx.shadowColor='rgba(0,0,0,0.4)'; ctx.shadowBlur=8;

    // Circle background với gradient
    const grad=ctx.createRadialGradient(x-size*0.2,y-size*0.2,0,x,y,size);
    grad.addColorStop(0,lightenColor(baseColor,60));
    grad.addColorStop(1,unit.moved?'#636e72':baseColor);
    ctx.beginPath(); ctx.arc(x,y,size,0,Math.PI*2);
    ctx.fillStyle=grad; ctx.fill();
    ctx.shadowBlur=0;

    // Viền
    ctx.strokeStyle=unit.shield?'#f1c40f':unit.moved?'rgba(255,255,255,0.3)':'#ffffff';
    ctx.lineWidth=unit.shield?3:2; ctx.stroke();

    // Icon unit
    ctx.font=`${HEX_SIZE*0.36}px Arial`;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(info.icon,x,y);

    // Shield icon
    if (unit.shield) {
        ctx.font=`${HEX_SIZE*0.26}px Arial`;
        ctx.fillText('🛡️',x+size*0.65,y-size*0.65);
        // Shield turns left
        ctx.fillStyle='#f1c40f';
        ctx.font=`bold ${HEX_SIZE*0.18}px Arial`;
        ctx.fillText(unit.shield.turnsLeft,x+size*0.65,y-size*0.2);
    }

    // HP bar
    const bW=HEX_SIZE*0.9,bH=5,bX=x-bW/2,bY=y+size+3;
    ctx.fillStyle='rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.roundRect(bX,bY,bW,bH,3); ctx.fill();
    const r=unit.hp/unit.maxHp;
    const hpColor=r>0.5?'#00b894':r>0.25?'#fdcb6e':'#d63031';
    ctx.fillStyle=hpColor; ctx.beginPath(); ctx.roundRect(bX,bY,bW*r,bH,3); ctx.fill();
}

function drawResourcePanel() {
    const player=gameMode==='online'?myPlayerNumber:currentPlayer;
    const res=playerResources[player], fi=FACTIONS[playerFactions[player]];

    // Panel với gradient
    const grad=ctx.createLinearGradient(10,10,330,54);
    grad.addColorStop(0,'rgba(0,0,0,0.8)');
    grad.addColorStop(1,'rgba(30,30,60,0.8)');
    ctx.fillStyle=grad; ctx.beginPath(); ctx.roundRect(10,10,320,44,10); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.1)'; ctx.lineWidth=1; ctx.stroke();

    ctx.font='16px Arial'; ctx.textAlign='left'; ctx.textBaseline='middle';
    ctx.fillText(fi.icon,18,32);
    ['GOLD','WOOD','STONE','FOOD','FISH'].forEach((t,i)=>{
        const info=RESOURCE_TYPES[t];
        ctx.font='13px Arial'; ctx.fillStyle='#ffffff';
        ctx.fillText(`${info.icon}${res[t]}`,40+i*56,32);
    });
}

function drawRecruitMenu() {
    if (!showRecruitMenu||!recruitCastle) return;
    const faction=playerFactions[recruitCastle.player];
    const {menuW,menuH,menuX,menuY,recruitableUnits,hasShieldBtn}=getRecruitMenuDimensions(faction);
    const gold=playerResources[recruitCastle.player].GOLD;

    // Backdrop blur effect
    ctx.fillStyle='rgba(10,10,30,0.95)'; ctx.beginPath(); ctx.roundRect(menuX,menuY,menuW,menuH,14); ctx.fill();
    // Gradient border
    const grad=ctx.createLinearGradient(menuX,menuY,menuX+menuW,menuY+menuH);
    grad.addColorStop(0,'#a29bfe'); grad.addColorStop(1,'#6c5ce7');
    ctx.strokeStyle=grad; ctx.lineWidth=2; ctx.stroke();

    ctx.fillStyle='#ffffff'; ctx.font='bold 15px Arial'; ctx.textAlign='center'; ctx.textBaseline='alphabetic';
    ctx.fillText(`${FACTIONS[faction].icon} Chiêu mộ quân`,menuX+menuW/2,menuY+28);

    // Gold display
    ctx.fillStyle='#f1c40f'; ctx.font='12px Arial';
    ctx.fillText(`💰 Vàng: ${gold}`,menuX+menuW/2,menuY+42);

    recruitableUnits.forEach(([type,info],i)=>{
        const btnY=menuY+50+i*44, canAfford=gold>=info.cost;
        const btnGrad=ctx.createLinearGradient(menuX+10,btnY,menuX+menuW-10,btnY+36);
        if (canAfford) { btnGrad.addColorStop(0,'rgba(108,92,231,0.8)'); btnGrad.addColorStop(1,'rgba(74,74,138,0.8)'); }
        else { btnGrad.addColorStop(0,'rgba(50,50,50,0.8)'); btnGrad.addColorStop(1,'rgba(40,40,40,0.8)'); }
        ctx.fillStyle=btnGrad; ctx.beginPath(); ctx.roundRect(menuX+10,btnY,menuW-20,36,8); ctx.fill();
        if (canAfford) { ctx.strokeStyle='rgba(162,155,254,0.5)'; ctx.lineWidth=1; ctx.stroke(); }
        ctx.fillStyle=canAfford?'#ffffff':'#666666'; ctx.font='13px Arial'; ctx.textAlign='left'; ctx.textBaseline='middle';
        ctx.fillText(`${info.icon} ${info.label}  HP:${info.hp} ATK:${info.attack}`,menuX+20,btnY+18);
        ctx.fillStyle=canAfford?'#f1c40f':'#666666'; ctx.textAlign='right';
        ctx.fillText(`💰${info.cost}`,menuX+menuW-16,btnY+18);
    });

    if (hasShieldBtn) {
        const shieldBtnY=menuY+menuH-48, hasFood=playerResources[recruitCastle.player].FOOD>=3;
        const sGrad=ctx.createLinearGradient(menuX+10,shieldBtnY,menuX+menuW-10,shieldBtnY+36);
        if (hasFood) { sGrad.addColorStop(0,'rgba(241,196,15,0.3)'); sGrad.addColorStop(1,'rgba(200,150,0,0.3)'); }
        else { sGrad.addColorStop(0,'rgba(50,50,50,0.8)'); sGrad.addColorStop(1,'rgba(40,40,40,0.8)'); }
        ctx.fillStyle=sGrad; ctx.beginPath(); ctx.roundRect(menuX+10,shieldBtnY,menuW-20,36,8); ctx.fill();
        ctx.fillStyle=hasFood?'#f1c40f':'#888888'; ctx.font='13px Arial'; ctx.textAlign='left'; ctx.textBaseline='middle';
        ctx.fillText(`🛡️ Kích hoạt Khiên cho ${UNIT_TYPES[selectedUnit.type].label}`,menuX+20,shieldBtnY+18);
        ctx.textAlign='right'; ctx.fillText('🌾3',menuX+menuW-16,shieldBtnY+18);
    }

    // Close button
    ctx.fillStyle='#d63031'; ctx.beginPath(); ctx.roundRect(menuX+menuW-30,menuY+6,22,22,6); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.font='bold 14px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('✕',menuX+menuW-19,menuY+17);
}

function drawEvolutionMenu() {
    if (!showEvolutionMenu) return;
    const menuW=500,menuH=420,menuX=canvas.width/2-menuW/2,menuY=canvas.height/2-menuH/2;
    const myPlayer=gameMode==='online'?myPlayerNumber:currentPlayer;
    const evo=playerEvolution[myPlayer], res=playerResources[myPlayer];

    ctx.fillStyle='rgba(10,10,30,0.97)'; ctx.beginPath(); ctx.roundRect(menuX,menuY,menuW,menuH,14); ctx.fill();
    const grad=ctx.createLinearGradient(menuX,menuY,menuX+menuW,menuY+menuH);
    grad.addColorStop(0,'#6c5ce7'); grad.addColorStop(1,'#a29bfe');
    ctx.strokeStyle=grad; ctx.lineWidth=2; ctx.stroke();

    ctx.fillStyle='#ffffff'; ctx.font='bold 16px Arial'; ctx.textAlign='center'; ctx.textBaseline='alphabetic';
    ctx.fillText('🌱 Cây Tiến Hóa',menuX+menuW/2,menuY+30);
    ctx.font='12px Arial'; ctx.fillStyle='#b2bec3';
    ctx.fillText(`💰${res.GOLD} 🌳${res.WOOD} 🗿${res.STONE} 🌾${res.FOOD} 🐟${res.FISH}`,menuX+menuW/2,menuY+50);

    const branches=Object.entries(EVOLUTION_TREE), colW=menuW/branches.length;
    branches.forEach(([key,branch],bi)=>{
        const bx=menuX+bi*colW+8;
        const hGrad=ctx.createLinearGradient(bx,menuY+58,bx,menuY+90);
        hGrad.addColorStop(0,'rgba(108,92,231,0.5)'); hGrad.addColorStop(1,'rgba(74,74,138,0.3)');
        ctx.fillStyle=hGrad; ctx.beginPath(); ctx.roundRect(bx,menuY+58,colW-16,32,6); ctx.fill();
        ctx.fillStyle='#ffffff'; ctx.font='bold 10px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText(`${branch.icon} ${branch.label}`,bx+(colW-16)/2,menuY+74);

        branch.nodes.forEach((node,ni)=>{
            const ny=menuY+100+ni*90;
            const isUnlocked=evo.unlocked.has(node.id);
            const reqMet=!node.requires||evo.unlocked.has(node.requires);
            const canAfford=Object.entries(node.cost).every(([t,a])=>res[t]>=a);

            const nGrad=ctx.createLinearGradient(bx,ny,bx,ny+80);
            if (isUnlocked){nGrad.addColorStop(0,'rgba(0,184,148,0.4)');nGrad.addColorStop(1,'rgba(0,150,120,0.3)');}
            else if(canAfford&&reqMet){nGrad.addColorStop(0,'rgba(108,92,231,0.6)');nGrad.addColorStop(1,'rgba(74,74,138,0.4)');}
            else{nGrad.addColorStop(0,'rgba(50,50,50,0.8)');nGrad.addColorStop(1,'rgba(40,40,40,0.8)');}
            ctx.fillStyle=nGrad; ctx.beginPath(); ctx.roundRect(bx,ny,colW-16,80,8); ctx.fill();
            if(isUnlocked){ctx.strokeStyle='#00b894';ctx.lineWidth=1.5;ctx.stroke();}
            else if(canAfford&&reqMet){ctx.strokeStyle='#6c5ce7';ctx.lineWidth=1.5;ctx.stroke();}

            ctx.fillStyle=isUnlocked?'#00b894':reqMet?'#ffffff':'#636e72';
            ctx.font='bold 10px Arial'; ctx.textAlign='center'; ctx.textBaseline='alphabetic';
            const words=node.label.split(' '); let line='',lineY=ny+16;
            words.forEach(w=>{const t=line+w+' ';if(t.length>14&&line!==''){ctx.fillText(line,bx+(colW-16)/2,lineY);line=w+' ';lineY+=14;}else line=t;});
            ctx.fillText(line,bx+(colW-16)/2,lineY);

            if(!isUnlocked){
                const costText=Object.entries(node.cost).map(([t,a])=>`${RESOURCE_TYPES[t].icon}${a}`).join(' ');
                ctx.fillStyle=canAfford&&reqMet?'#f1c40f':'#636e72'; ctx.font='10px Arial';
                ctx.fillText(costText,bx+(colW-16)/2,ny+60);
                if(!reqMet){ctx.fillStyle='#d63031';ctx.fillText('🔒 Cần mở trước',bx+(colW-16)/2,ny+72);}
            } else {
                ctx.fillStyle='#00b894'; ctx.font='bold 11px Arial'; ctx.fillText('✓ Đã mở',bx+(colW-16)/2,ny+65);
            }
        });
    });

    ctx.fillStyle='#d63031'; ctx.beginPath(); ctx.roundRect(menuX+menuW-34,menuY+8,24,24,6); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.font='bold 14px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('✕',menuX+menuW-22,menuY+20);
}

function drawInfo() {
    const grad=ctx.createLinearGradient(canvas.width-180,10,canvas.width-10,54);
    grad.addColorStop(0,'rgba(0,0,0,0.8)'); grad.addColorStop(1,'rgba(30,30,60,0.8)');
    ctx.fillStyle=grad; ctx.beginPath(); ctx.roundRect(canvas.width-180,10,170,44,10); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.1)'; ctx.lineWidth=1; ctx.stroke();

    ctx.font='bold 15px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    if (aiThinking){ctx.fillStyle='#fdcb6e';ctx.fillText('AI đang suy nghĩ...',canvas.width-95,32);}
    else if(gameMode==='online'&&!isMyTurn){ctx.fillStyle='#b2bec3';ctx.fillText('Đợi đối thủ...',canvas.width-95,32);}
    else{ctx.fillStyle=currentPlayer===1?'#d63031':'#0984e3';ctx.fillText(`Lượt: Player ${currentPlayer}`,canvas.width-95,32);}

    if (!selectedHex||showRecruitMenu||showEvolutionMenu) return;
    const terrain=TERRAIN_TYPES[mapData[selectedHex.row][selectedHex.col]];
    const uH=units.find(u=>u.row===selectedHex.row&&u.col===selectedHex.col);
    const cH=castles.find(c=>c.row===selectedHex.row&&c.col===selectedHex.col);
    const sH=smallCastles.find(c=>c.row===selectedHex.row&&c.col===selectedHex.col);
    const rH=resources.find(r=>r.row===selectedHex.row&&r.col===selectedHex.col);
    const {y}=getHexCenter(selectedHex.row,selectedHex.col);
    const pW=240,pH=90,pX=10,pY=y<canvas.height/2?canvas.height-pH-10:65;

    const pGrad=ctx.createLinearGradient(pX,pY,pX+pW,pY+pH);
    pGrad.addColorStop(0,'rgba(0,0,0,0.85)'); pGrad.addColorStop(1,'rgba(20,20,50,0.85)');
    ctx.fillStyle=pGrad; ctx.beginPath(); ctx.roundRect(pX,pY,pW,pH,10); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.1)'; ctx.lineWidth=1; ctx.stroke();

    ctx.fillStyle='#ffffff'; ctx.font='bold 14px Arial'; ctx.textAlign='left'; ctx.textBaseline='alphabetic';
    ctx.fillText(`Địa hình: ${terrain.label}`,pX+10,pY+28);
    ctx.fillStyle='#b2bec3'; ctx.font='12px Arial';
    ctx.fillText(`Vị trí: hàng ${selectedHex.row+1}, cột ${selectedHex.col+1}`,pX+10,pY+48);
    if(uH){const info=UNIT_TYPES[uH.type];ctx.fillStyle=uH.player===1?'#d63031':'#0984e3';ctx.font='bold 12px Arial';ctx.fillText(`${info.icon} ${info.label} P${uH.player} | HP:${uH.hp}${uH.shield?` 🛡️${uH.shield.turnsLeft}`:''}`,pX+10,pY+70);}
    else if(cH){ctx.fillStyle=cH.player===1?'#d63031':'#0984e3';ctx.font='bold 12px Arial';ctx.fillText(`🏰 Thành trì P${cH.player} | HP:${cH.hp}/${cH.maxHp}`,pX+10,pY+70);}
    else if(sH){const owner=sH.player===0?'Trung lập':`P${sH.player}`;ctx.fillStyle='#fdcb6e';ctx.font='bold 12px Arial';ctx.fillText(`🏯 Thành trì nhỏ (${owner}) | HP:${sH.hp}/${sH.maxHp}`,pX+10,pY+70);}
    else if(rH){const info=RESOURCE_TYPES[rH.type];ctx.fillStyle=info.color;ctx.font='bold 12px Arial';ctx.fillText(`${info.icon} ${info.label} | Còn lại: ${rH.amount}`,pX+10,pY+70);}
}

function drawEvolutionButton() {
    const btnW=140,btnH=38,btnX=canvas.width-btnW-10,btnY=canvas.height-btnH-55;
    const grad=ctx.createLinearGradient(btnX,btnY,btnX+btnW,btnY+btnH);
    grad.addColorStop(0,'#a29bfe'); grad.addColorStop(1,'#6c5ce7');
    ctx.fillStyle=grad; ctx.beginPath(); ctx.roundRect(btnX,btnY,btnW,btnH,10); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.font='bold 13px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('🌱 Tiến Hóa',btnX+btnW/2,btnY+btnH/2);
}

function drawEndTurnButton() {
    const btnW=140,btnH=38,btnX=canvas.width-btnW-10,btnY=canvas.height-btnH-10;
    const disabled=aiThinking||(gameMode==='online'&&!isMyTurn);
    const grad=ctx.createLinearGradient(btnX,btnY,btnX+btnW,btnY+btnH);
    if(disabled){grad.addColorStop(0,'rgba(100,100,100,0.6)');grad.addColorStop(1,'rgba(80,80,80,0.6)');}
    else{grad.addColorStop(0,'#00b894');grad.addColorStop(1,'#00cec9');}
    ctx.fillStyle=grad; ctx.beginPath(); ctx.roundRect(btnX,btnY,btnW,btnH,10); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.font='bold 14px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText('Kết thúc lượt',btnX+btnW/2,btnY+btnH/2);
}

function drawGameOver() {
    ctx.fillStyle='rgba(0,0,0,0.85)'; ctx.fillRect(0,0,canvas.width,canvas.height);
    const win=winner===myPlayerNumber||(gameMode==='ai'&&winner===1);

    // Win/Lose text với glow effect
    ctx.shadowColor=win?'#00b894':'#d63031'; ctx.shadowBlur=30;
    ctx.fillStyle=win?'#00b894':'#d63031'; ctx.font='bold 52px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(win?'Bạn thắng! 🎉':gameMode==='ai'?'AI thắng! 🤖':'Đối thủ thắng! 😢',canvas.width/2,canvas.height/2-40);
    ctx.shadowBlur=0;

    // Play again button với gradient
    const btnGrad=ctx.createLinearGradient(canvas.width/2-80,canvas.height/2+25,canvas.width/2+80,canvas.height/2+69);
    btnGrad.addColorStop(0,'#00b894'); btnGrad.addColorStop(1,'#00cec9');
    ctx.fillStyle=btnGrad; ctx.beginPath(); ctx.roundRect(canvas.width/2-80,canvas.height/2+25,160,44,12); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.font='bold 16px Arial';
    ctx.fillText('Chơi lại',canvas.width/2,canvas.height/2+47);
}

canvas.addEventListener('click', (e) => {
    const rect=canvas.getBoundingClientRect();
    const mouseX=e.clientX-rect.left, mouseY=e.clientY-rect.top;

    if (gameOver) {
        if(mouseX>=canvas.width/2-80&&mouseX<=canvas.width/2+80&&mouseY>=canvas.height/2+25&&mouseY<=canvas.height/2+69) location.reload();
        return;
    }

    if (showRecruitMenu&&recruitCastle) {
        const faction=playerFactions[recruitCastle.player];
        const {menuW,menuH,menuX,menuY,recruitableUnits,hasShieldBtn}=getRecruitMenuDimensions(faction);
        if(mouseX>=menuX+menuW-30&&mouseX<=menuX+menuW-8&&mouseY>=menuY+6&&mouseY<=menuY+28){showRecruitMenu=false;recruitCastle=null;return;}
        if(hasShieldBtn){const sy=menuY+menuH-48;if(mouseX>=menuX+10&&mouseX<=menuX+menuW-10&&mouseY>=sy&&mouseY<=sy+36){applyShield(selectedUnit);showRecruitMenu=false;recruitCastle=null;return;}}
        recruitableUnits.forEach(([type],i)=>{const btnY=menuY+50+i*44;if(mouseX>=menuX+10&&mouseX<=menuX+menuW-10&&mouseY>=btnY&&mouseY<=btnY+36)recruitUnit(type,recruitCastle);});
        return;
    }

    if (showEvolutionMenu) {
        const menuW=500,menuH=420,menuX=canvas.width/2-menuW/2,menuY=canvas.height/2-menuH/2;
        if(mouseX>=menuX+menuW-34&&mouseX<=menuX+menuW-10&&mouseY>=menuY+8&&mouseY<=menuY+32){showEvolutionMenu=false;return;}
        const myPlayer=gameMode==='online'?myPlayerNumber:currentPlayer;
        const evo=playerEvolution[myPlayer],res=playerResources[myPlayer];
        const branches=Object.entries(EVOLUTION_TREE),colW=menuW/branches.length;
        branches.forEach(([,branch],bi)=>{
            const bx=menuX+bi*colW+8;
            branch.nodes.forEach((node,ni)=>{
                const ny=menuY+100+ni*90;
                if(mouseX>=bx&&mouseX<=bx+colW-16&&mouseY>=ny&&mouseY<=ny+80){
                    if(evo.unlocked.has(node.id)){showNotification('Đã mở khóa rồi!','info');return;}
                    if(node.requires&&!evo.unlocked.has(node.requires)){showNotification('Cần mở khóa cấp trước!','error');return;}
                    if(!Object.entries(node.cost).every(([t,a])=>res[t]>=a)){showNotification('Không đủ tài nguyên!','error');return;}
                    Object.entries(node.cost).forEach(([t,a])=>{res[t]-=a;});
                    evo.unlocked.add(node.id); applyEvolutionEffect(node.id,myPlayer);
                    showNotification(`Tiến hóa thành công: ${node.label}! 🌱`,'success');
                }
            });
        });
        return;
    }

    if(gameMode==='ai'&&(aiThinking||currentPlayer===2)) return;
    if(gameMode==='online'&&!isMyTurn) return;

    const evoX=canvas.width-150,evoY=canvas.height-93;
    if(mouseX>=evoX&&mouseX<=evoX+140&&mouseY>=evoY&&mouseY<=evoY+38){showEvolutionMenu=true;return;}

    const btnX=canvas.width-150,btnY=canvas.height-48;
    if(mouseX>=btnX&&mouseX<=btnX+140&&mouseY>=btnY&&mouseY<=btnY+38){
        if(gameMode==='ai'){
            units.filter(u=>u.player===1&&u.canCollect).forEach(u=>collectResources(u));
            currentPlayer=2; units.forEach(u=>{u.moved=false;u.attacked=false;});
            selectedUnit=null;selectedHex=null;reachableHexes=[];attackableUnits=[];
            doAITurn();
        } else {
            isMyTurn=false; units.forEach(u=>{u.moved=false;u.attacked=false;});
            selectedUnit=null;selectedHex=null;reachableHexes=[];attackableUnits=[];
            socket.emit('playerMove',{endTurn:true});
        }
        return;
    }

    const clicked=(()=>{
        for(let row=0;row<GRID_ROWS;row++) for(let col=0;col<GRID_COLS;col++){
            const {x,y}=getHexCenter(row,col);
            if(Math.sqrt((mouseX-x)**2+(mouseY-y)**2)<HEX_SIZE*0.95) return{row,col};
        }
        return null;
    })();
    if(!clicked) return;

    const cU=units.find(u=>u.row===clicked.row&&u.col===clicked.col);
    const cC=castles.find(c=>c.row===clicked.row&&c.col===clicked.col);
    const cS=smallCastles.find(c=>c.row===clicked.row&&c.col===clicked.col);
    const myPlayer=gameMode==='online'?myPlayerNumber:currentPlayer;

    if((cC&&cC.player===myPlayer)||(cS&&cS.player===myPlayer)){showRecruitMenu=true;recruitCastle=cC||cS;reachableHexes=[];attackableUnits=[];return;}

    if(selectedUnit&&!selectedUnit.attacked){
        const target=attackableUnits.find(u=>u.row===clicked.row&&u.col===clicked.col);
        if(target){performAttack(selectedUnit,target);return;}
    }

    if(selectedUnit&&!selectedUnit.moved){
        if(reachableHexes.some(h=>h.row===clicked.row&&h.col===clicked.col)){
            const fromRow=selectedUnit.row, fromCol=selectedUnit.col;
            animateUnitMove(selectedUnit, fromRow, fromCol, clicked.row, clicked.col);
            selectedUnit.row=clicked.row; selectedUnit.col=clicked.col;
            selectedUnit.moved=true; selectedHex=clicked;
            attackableUnits=getAttackableUnits(selectedUnit); reachableHexes=[];
            collectResources(selectedUnit);
            if(selectedUnit.type==='WITCH'){const n=getNeighbors(selectedUnit.row,selectedUnit.col);if(n.some(nb=>mapData[nb.row][nb.col]==='FOREST'))showNotification('Phù Thủy đứng cạnh rừng! Mở thành trì để triệu hồi thú! 🌿','info');}
            if(selectedUnit.type==='DRUID') druidHeal(selectedUnit);
            if(gameMode==='online') socket.emit('playerMove',{unitId:selectedUnit.id,toRow:clicked.row,toCol:clicked.col});
            return;
        }
    }

    if(cU&&cU.player===myPlayer&&!cU.moved){selectedUnit=cU;selectedHex=clicked;reachableHexes=getReachableHexes(cU);attackableUnits=getAttackableUnits(cU);return;}
    selectedUnit=null; selectedHex=clicked; reachableHexes=[]; attackableUnits=[];
});

function gameLoop() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    updateUnitAnimations();
    updateAnimations();
    drawMap();
    resources.forEach(r=>{if(visibleHexes.has(`${r.row},${r.col}`))drawResource(r);});
    castles.forEach(c=>{if(visibleHexes.has(`${c.row},${c.col}`))drawCastle(c,true);});
    smallCastles.forEach(c=>{if(visibleHexes.has(`${c.row},${c.col}`))drawCastle(c,false);});
    units.forEach(u=>{if(visibleHexes.has(`${u.row},${u.col}`))drawUnit(u);});
    drawFloatingTexts();
    drawResourcePanel();
    drawInfo();
    if(!gameOver){drawEndTurnButton();drawEvolutionButton();}
    if(gameOver) drawGameOver();
    drawRecruitMenu();
    drawEvolutionMenu();
    requestAnimationFrame(gameLoop);
}

gameLoop();