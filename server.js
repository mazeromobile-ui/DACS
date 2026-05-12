const express = require('express');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const sql = require('mssql');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const dbConfig = {
    server: 'localhost\\SQLEXPRESS',
    database: 'Turn2Havion',
    user: 'turn2havion',
    password: '123456',
    options: { encrypt: false, trustServerCertificate: true }
};

async function connectDB() {
    try {
        await sql.connect(dbConfig);
        console.log('✅ Kết nối SQL Server thành công!');
        await initDB();
    } catch (err) {
        console.error('❌ Lỗi kết nối database:', err.message);
    }
}

// Tự động tạo/cập nhật bảng nếu chưa có
async function initDB() {
    try {
        // Thêm cột role nếu chưa có
        await sql.query`
            IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='PLAYERS' AND COLUMN_NAME='role')
            ALTER TABLE PLAYERS ADD role NVARCHAR(10) DEFAULT 'user'
        `;
        // Thêm cột rank_name nếu chưa có
        await sql.query`
            IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='LEADERBOARD' AND COLUMN_NAME='rank_name')
            ALTER TABLE LEADERBOARD ADD rank_name NVARCHAR(20) DEFAULT N'Sắt'
        `;
        // Thêm cột rank_points nếu chưa có
        await sql.query`
            IF NOT EXISTS (SELECT * FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='LEADERBOARD' AND COLUMN_NAME='rank_points')
            ALTER TABLE LEADERBOARD ADD rank_points INT DEFAULT 0
        `;
        console.log('✅ Database schema cập nhật thành công!');
    } catch (err) {
        console.error('❌ Lỗi initDB:', err.message);
    }
}

connectDB();

// =====================
// RANK SYSTEM
// =====================
const RANKS = [
    { name: 'Sắt',      minPoints: 0   },
    { name: 'Đồng',     minPoints: 100 },
    { name: 'Bạc',      minPoints: 200 },
    { name: 'Vàng',     minPoints: 300 },
    { name: 'Bạch Kim', minPoints: 400 },
    { name: 'Lục Bảo',  minPoints: 500 },
    { name: 'Kim Cương', minPoints: 600 },
];

const RANK_ICONS = {
    'Sắt': '🪨', 'Đồng': '🟤', 'Bạc': '⚪',
    'Vàng': '🟡', 'Bạch Kim': '💠', 'Lục Bảo': '💚', 'Kim Cương': '💎'
};

function getRankByPoints(points) {
    let rank = RANKS[0];
    for (const r of RANKS) {
        if (points >= r.minPoints) rank = r;
    }
    return rank;
}

function getPointsInRank(points) {
    const rank = getRankByPoints(points);
    return points - rank.minPoints;
}

// =====================
// TẠO MAP
// =====================
function generateMap() {
    const GRID_COLS = 12, GRID_ROWS = 9;
    const mapData = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        mapData[row] = [];
        for (let col = 0; col < GRID_COLS; col++) mapData[row][col] = 'PLAINS';
    }

    function getNeighbors(row, col) {
        const neighbors = [], isOdd = row % 2 === 1;
        const dirs = isOdd ? [[-1,0],[-1,1],[0,1],[1,1],[1,0],[0,-1]] : [[-1,-1],[-1,0],[0,1],[1,0],[1,-1],[0,-1]];
        for (const [dr, dc] of dirs) {
            const nr = row + dr, nc = col + dc;
            if (nr >= 0 && nr < GRID_ROWS && nc >= 0 && nc < GRID_COLS) neighbors.push({ row: nr, col: nc });
        }
        return neighbors;
    }

    function hexDistance(r1, c1, r2, c2) {
        const tocube = (r, c) => { const x = c-(r-(r&1))/2, z=r, y=-x-z; return {x,y,z}; };
        const a = tocube(r1,c1), b = tocube(r2,c2);
        return Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y), Math.abs(a.z-b.z));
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
                        visited.add(key); mapData[neighbor.row][neighbor.col] = type; cluster.push(neighbor);
                    }
                }
                i++;
            }
        }
    }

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
    return { mapData, spawn1, spawn2 };
}

// =====================
// API ĐĂNG KÝ
// =====================
app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password)
        return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin!' });
    try {
        const check = await sql.query`SELECT id FROM PLAYERS WHERE username=${username} OR email=${email}`;
        if (check.recordset.length > 0)
            return res.status(400).json({ message: 'Username hoặc email đã tồn tại!' });

        const hashedPassword = await bcrypt.hash(password, 10);
        await sql.query`
            INSERT INTO PLAYERS (username, email, password_hash, total_score, role, created_at)
            VALUES (${username}, ${email}, ${hashedPassword}, 0, 'user', GETDATE())
        `;
        const newPlayer = await sql.query`SELECT id FROM PLAYERS WHERE username=${username}`;
        const playerId = newPlayer.recordset[0].id;
        await sql.query`
            INSERT INTO LEADERBOARD (player_id, rank, wins, losses, score, rank_name, rank_points, updated_at)
            VALUES (${playerId}, 0, 0, 0, 0, N'Sắt', 0, GETDATE())
        `;
        res.json({ message: 'Đăng ký thành công!' });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API ĐĂNG NHẬP
// =====================
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
        return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin!' });
    try {
        const result = await sql.query`SELECT * FROM PLAYERS WHERE username=${username}`;
        if (result.recordset.length === 0)
            return res.status(400).json({ message: 'Username không tồn tại!' });

        const player = result.recordset[0];
        const isMatch = await bcrypt.compare(password, player.password_hash);
        if (!isMatch)
            return res.status(400).json({ message: 'Mật khẩu không đúng!' });

        // Lấy rank info
        const rankResult = await sql.query`SELECT * FROM LEADERBOARD WHERE player_id=${player.id}`;
        const rankData = rankResult.recordset[0] || { rank_name: 'Sắt', rank_points: 0, wins: 0, losses: 0, score: 0 };

        res.json({
            message: 'Đăng nhập thành công!',
            player: {
                id: player.id,
                username: player.username,
                email: player.email,
                role: player.role || 'user',
                total_score: player.total_score,
                rank_name: rankData.rank_name || 'Sắt',
                rank_points: rankData.rank_points || 0,
                wins: rankData.wins || 0,
                losses: rankData.losses || 0,
            }
        });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API ADMIN - Lấy danh sách players
// =====================
app.get('/api/admin/players', async (req, res) => {
    try {
        const result = await sql.query`
            SELECT p.id, p.username, p.email, p.role, p.created_at,
                   l.wins, l.losses, l.score, l.rank_name, l.rank_points
            FROM PLAYERS p
            LEFT JOIN LEADERBOARD l ON p.id = l.player_id
            ORDER BY p.created_at DESC
        `;
        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API ADMIN - Xóa player
// =====================
app.delete('/api/admin/players/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await sql.query`DELETE FROM LEADERBOARD WHERE player_id=${id}`;
        await sql.query`DELETE FROM GAME_PLAYERS WHERE player_id=${id}`;
        await sql.query`DELETE FROM MATCH_HISTORY WHERE winner_id=${id}`;
        await sql.query`DELETE FROM PLAYERS WHERE id=${id}`;
        res.json({ message: 'Xóa tài khoản thành công!' });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API ADMIN - Thống kê
// =====================
app.get('/api/admin/stats', async (req, res) => {
    try {
        const totalPlayers = await sql.query`SELECT COUNT(*) as count FROM PLAYERS`;
        const totalMatches = await sql.query`SELECT COUNT(*) as count FROM GAME_SESSIONS`;
        const totalWins = await sql.query`SELECT COUNT(*) as count FROM MATCH_HISTORY`;
        res.json({
            totalPlayers: totalPlayers.recordset[0].count,
            totalMatches: totalMatches.recordset[0].count,
            totalWins: totalWins.recordset[0].count,
        });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API BẢNG XẾP HẠNG
// =====================
app.get('/api/leaderboard', async (req, res) => {
    try {
        const result = await sql.query`
            SELECT TOP 20
                p.username, l.rank, l.wins, l.losses, l.score,
                l.rank_name, l.rank_points
            FROM LEADERBOARD l
            JOIN PLAYERS p ON l.player_id = p.id
            ORDER BY l.score DESC
        `;
        res.json(result.recordset);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// API lấy profile
// =====================
app.get('/api/profile/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const player = await sql.query`
            SELECT p.id, p.username, p.email, p.created_at,
                   l.wins, l.losses, l.score, l.rank_name, l.rank_points
            FROM PLAYERS p
            LEFT JOIN LEADERBOARD l ON p.id = l.player_id
            WHERE p.id = ${id}
        `;
        if (player.recordset.length === 0)
            return res.status(404).json({ message: 'Không tìm thấy người chơi!' });

        const matches = await sql.query`
            SELECT TOP 10
                mh.played_at,
                mh.turns_played,
                CASE WHEN mh.winner_id = ${id} THEN 'Thắng' ELSE 'Thua' END as result,
                CASE WHEN mh.winner_id = ${id} THEN p2.username ELSE p1.username END as opponent
            FROM MATCH_HISTORY mh
            JOIN GAME_SESSIONS gs ON mh.session_id = gs.id
            JOIN GAME_PLAYERS gp1 ON gs.id = gp1.session_id AND gp1.player_id = ${id}
            JOIN PLAYERS p1 ON gp1.player_id = p1.id
            LEFT JOIN GAME_PLAYERS gp2 ON gs.id = gp2.session_id AND gp2.player_id != ${id}
            LEFT JOIN PLAYERS p2 ON gp2.player_id = p2.id
            ORDER BY mh.played_at DESC
        `;

        res.json({
            player: player.recordset[0],
            matches: matches.recordset
        });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server: ' + err.message });
    }
});

// =====================
// LƯU KẾT QUẢ + CẬP NHẬT RANK
// =====================
async function saveMatchResult(winnerId, loserId, turnsPlayed, sessionId) {
    try {
        await sql.query`
            INSERT INTO MATCH_HISTORY (session_id, winner_id, turns_played, played_at)
            VALUES (${sessionId}, ${winnerId}, ${turnsPlayed}, GETDATE())
        `;

        // Cập nhật điểm winner (+20)
        const winnerLB = await sql.query`SELECT * FROM LEADERBOARD WHERE player_id=${winnerId}`;
        if (winnerLB.recordset.length > 0) {
            const newPoints = (winnerLB.recordset[0].rank_points || 0) + 20;
            const newScore = (winnerLB.recordset[0].score || 0) + 20;
            const newRank = getRankByPoints(newScore);
            await sql.query`
                UPDATE LEADERBOARD SET
                    wins = wins + 1,
                    score = ${newScore},
                    rank_points = ${newPoints},
                    rank_name = ${newRank.name},
                    updated_at = GETDATE()
                WHERE player_id = ${winnerId}
            `;
        }

        // Cập nhật điểm loser (-10, không xuống dưới 0)
        const loserLB = await sql.query`SELECT * FROM LEADERBOARD WHERE player_id=${loserId}`;
        if (loserLB.recordset.length > 0) {
            const newScore = Math.max(0, (loserLB.recordset[0].score || 0) - 10);
            const newPoints = getPointsInRank(newScore);
            const newRank = getRankByPoints(newScore);
            await sql.query`
                UPDATE LEADERBOARD SET
                    losses = losses + 1,
                    score = ${newScore},
                    rank_points = ${newPoints},
                    rank_name = ${newRank.name},
                    updated_at = GETDATE()
                WHERE player_id = ${loserId}
            `;
        }

        console.log('✅ Lưu kết quả và cập nhật rank thành công!');
    } catch (err) {
        console.error('❌ Lỗi lưu kết quả:', err.message);
    }
}

// =====================
// SOCKET.IO - MATCHMAKING THEO RANK
// =====================
const waitingPlayers = []; // [{ socket, playerData, rankScore }]
const rooms = {};

function findMatch(newSocket, newPlayerData) {
    const newScore = newPlayerData.total_score || 0;

    // Tìm người có rank gần nhất (trong khoảng 100 điểm)
    let bestMatch = null;
    let bestDiff = Infinity;

    for (let i = 0; i < waitingPlayers.length; i++) {
        const waiting = waitingPlayers[i];
        const diff = Math.abs((waiting.playerData.total_score || 0) - newScore);
        if (diff < bestDiff) {
            bestDiff = diff;
            bestMatch = i;
        }
    }

    // Nếu tìm được người cùng rank (trong 200 điểm) thì ghép
    if (bestMatch !== null && bestDiff <= 200) {
        return bestMatch;
    }

    // Nếu đã đợi quá 30s thì ghép với bất kỳ ai
    const now = Date.now();
    for (let i = 0; i < waitingPlayers.length; i++) {
        if (now - waitingPlayers[i].joinTime > 30000) return i;
    }

    return null;
}

io.on('connection', (socket) => {
    console.log(`🔌 Player kết nối: ${socket.id}`);

    socket.on('findGame', (playerData) => {
        socket.playerData = playerData;

        const matchIdx = findMatch(socket, playerData);

        if (matchIdx !== null) {
            const opponent = waitingPlayers.splice(matchIdx, 1)[0];
            const roomId = `room_${Date.now()}`;
            const { mapData: sharedMap, spawn1, spawn2 } = generateMap();

            rooms[roomId] = {
                player1: opponent.socket,
                player2: socket,
                currentPlayer: 1,
                turnsPlayed: 0,
                sessionId: null
            };

            opponent.socket.join(roomId);
            socket.join(roomId);
            opponent.socket.roomId = roomId;
            socket.roomId = roomId;

            sql.query`INSERT INTO GAME_SESSIONS (status, created_at) VALUES ('playing', GETDATE())`.then(async () => {
                const session = await sql.query`SELECT TOP 1 id FROM GAME_SESSIONS ORDER BY id DESC`;
                rooms[roomId].sessionId = session.recordset[0].id;
            });

            opponent.socket.emit('gameStart', {
                roomId, playerNumber: 1,
                opponent: { username: playerData.username, rank_name: playerData.rank_name },
                opponentFaction: playerData.faction,
                mapData: sharedMap, spawn1, spawn2
            });
            socket.emit('gameStart', {
                roomId, playerNumber: 2,
                opponent: { username: opponent.playerData.username, rank_name: opponent.playerData.rank_name },
                opponentFaction: opponent.playerData.faction,
                mapData: sharedMap, spawn1, spawn2
            });

            console.log(`🎮 Ghép phòng ${roomId}: ${opponent.playerData.username} (${opponent.playerData.rank_name}) vs ${playerData.username} (${playerData.rank_name})`);
        } else {
            waitingPlayers.push({ socket, playerData, joinTime: Date.now() });
            socket.emit('waiting', { message: 'Đang tìm đối thủ cùng rank...' });
            console.log(`🔍 ${playerData.username} (${playerData.rank_name || 'Sắt'}) đang tìm trận...`);
        }
    });

    socket.on('playerMove', (moveData) => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId]) return;
        socket.to(roomId).emit('opponentMove', moveData);
        rooms[roomId].turnsPlayed++;
    });

    socket.on('gameOver', async (data) => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId]) return;
        const room = rooms[roomId];
        socket.to(roomId).emit('opponentWon', data);

        if (room.sessionId) {
            const winnerId = data.winnerPlayerNumber === 1 ? room.player1.playerData.id : room.player2.playerData.id;
            const loserId = data.winnerPlayerNumber === 1 ? room.player2.playerData.id : room.player1.playerData.id;
            await saveMatchResult(winnerId, loserId, room.turnsPlayed, room.sessionId);
            await sql.query`UPDATE GAME_SESSIONS SET status='finished', ended_at=GETDATE() WHERE id=${room.sessionId}`;
        }
        delete rooms[roomId];
    });

    socket.on('disconnect', () => {
        console.log(`❌ Player ngắt kết nối: ${socket.id}`);
        const idx = waitingPlayers.findIndex(w => w.socket.id === socket.id);
        if (idx !== -1) waitingPlayers.splice(idx, 1);
        if (socket.roomId && rooms[socket.roomId]) {
            socket.to(socket.roomId).emit('opponentDisconnected');
            delete rooms[socket.roomId];
        }
    });
});

const PORT = 3000;
server.listen(PORT, () => console.log(`🚀 Server đang chạy tại http://localhost:${PORT}`));