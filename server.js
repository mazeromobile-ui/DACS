const express = require('express');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const sql = require('mssql');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

const dbConfig = {
    server: 'localhost\\SQLEXPRESS',
    database: 'Turn2Havion',
    user: 'turn2havion',
    password: '123456',
    options: {
        encrypt: false,
        trustServerCertificate: true,
    }
};

async function connectDB() {
    try {
        await sql.connect(dbConfig);
        console.log('✅ Kết nối SQL Server thành công!');
    } catch (err) {
        console.error('❌ Lỗi kết nối database:', err.message);
    }
}
connectDB();

// =====================
// TẠO MAP
// =====================
function generateMap() {
    const GRID_COLS = 12;
    const GRID_ROWS = 9;

    const mapData = [];
    for (let row = 0; row < GRID_ROWS; row++) {
        mapData[row] = [];
        for (let col = 0; col < GRID_COLS; col++) {
            mapData[row][col] = 'PLAINS';
        }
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

    // Tìm 2 spawn point cách xa nhau nhất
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
        // Clear bán kính 3 ô xung quanh spawn
        for (let r = Math.max(0, row - 3); r <= Math.min(GRID_ROWS - 1, row + 3); r++) {
            for (let c = Math.max(0, col - 3); c <= Math.min(GRID_COLS - 1, col + 3); c++) {
                const dist = hexDistance(row, col, r, c);
                if (dist <= 3) {
                    mapData[r][c] = 'PLAINS';
                }
            }
        }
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
        const check = await sql.query`
            SELECT id FROM PLAYERS WHERE username = ${username} OR email = ${email}
        `;
        if (check.recordset.length > 0)
            return res.status(400).json({ message: 'Username hoặc email đã tồn tại!' });

        const hashedPassword = await bcrypt.hash(password, 10);
        await sql.query`
            INSERT INTO PLAYERS (username, email, password_hash, total_score, created_at)
            VALUES (${username}, ${email}, ${hashedPassword}, 0, GETDATE())
        `;

        const newPlayer = await sql.query`SELECT id FROM PLAYERS WHERE username = ${username}`;
        await sql.query`
            INSERT INTO LEADERBOARD (player_id, rank, wins, losses, score, updated_at)
            VALUES (${newPlayer.recordset[0].id}, 0, 0, 0, 0, GETDATE())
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
        const result = await sql.query`SELECT * FROM PLAYERS WHERE username = ${username}`;
        if (result.recordset.length === 0)
            return res.status(400).json({ message: 'Username không tồn tại!' });

        const player = result.recordset[0];
        const isMatch = await bcrypt.compare(password, player.password_hash);
        if (!isMatch)
            return res.status(400).json({ message: 'Mật khẩu không đúng!' });

        res.json({
            message: 'Đăng nhập thành công!',
            player: {
                id: player.id,
                username: player.username,
                email: player.email,
                total_score: player.total_score
            }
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
            SELECT TOP 10
                p.username, l.rank, l.wins, l.losses, l.score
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
// LƯU KẾT QUẢ
// =====================
async function saveMatchResult(winnerId, loserId, turnsPlayed, sessionId) {
    try {
        await sql.query`
            INSERT INTO MATCH_HISTORY (session_id, winner_id, turns_played, played_at)
            VALUES (${sessionId}, ${winnerId}, ${turnsPlayed}, GETDATE())
        `;
        await sql.query`
            UPDATE LEADERBOARD SET wins = wins + 1, score = score + 10, updated_at = GETDATE()
            WHERE player_id = ${winnerId}
        `;
        await sql.query`
            UPDATE LEADERBOARD SET losses = losses + 1, updated_at = GETDATE()
            WHERE player_id = ${loserId}
        `;
        console.log('✅ Lưu kết quả trận đấu thành công!');
    } catch (err) {
        console.error('❌ Lỗi lưu kết quả:', err.message);
    }
}

// =====================
// SOCKET.IO
// =====================
const waitingPlayers = [];
const rooms = {};

io.on('connection', (socket) => {
    console.log(`🔌 Player kết nối: ${socket.id}`);

    socket.on('findGame', (playerData) => {
        socket.playerData = playerData;
        waitingPlayers.push(socket);
        console.log(`🔍 ${playerData.username} đang tìm trận...`);

        if (waitingPlayers.length >= 2) {
            const player1 = waitingPlayers.shift();
            const player2 = waitingPlayers.shift();
            const roomId = `room_${Date.now()}`;
            const { mapData: sharedMap, spawn1, spawn2 } = generateMap();

            rooms[roomId] = {
                player1, player2,
                currentPlayer: 1,
                turnsPlayed: 0,
                sessionId: null
            };

            player1.join(roomId);
            player2.join(roomId);
            player1.roomId = roomId;
            player2.roomId = roomId;

            sql.query`INSERT INTO GAME_SESSIONS (status, created_at) VALUES ('playing', GETDATE())`.then(async () => {
                const session = await sql.query`SELECT TOP 1 id FROM GAME_SESSIONS ORDER BY id DESC`;
                rooms[roomId].sessionId = session.recordset[0].id;
            });

            player1.emit('gameStart', { roomId, playerNumber: 1, opponent: player2.playerData, mapData: sharedMap, spawn1, spawn2 });
            player2.emit('gameStart', { roomId, playerNumber: 2, opponent: player1.playerData, mapData: sharedMap, spawn1, spawn2 });

            console.log(`🎮 Tạo phòng ${roomId}: ${player1.playerData.username} vs ${player2.playerData.username}`);
        } else {
            socket.emit('waiting', { message: 'Đang tìm đối thủ...' });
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
            await sql.query`UPDATE GAME_SESSIONS SET status = 'finished', ended_at = GETDATE() WHERE id = ${room.sessionId}`;
        }
        delete rooms[roomId];
    });

    socket.on('disconnect', () => {
        console.log(`❌ Player ngắt kết nối: ${socket.id}`);
        const idx = waitingPlayers.indexOf(socket);
        if (idx !== -1) waitingPlayers.splice(idx, 1);
        if (socket.roomId && rooms[socket.roomId]) {
            socket.to(socket.roomId).emit('opponentDisconnected');
            delete rooms[socket.roomId];
        }
    });
});

const PORT = 3000;
server.listen(PORT, () => {
    console.log(`🚀 Server đang chạy tại http://localhost:${PORT}`);
});