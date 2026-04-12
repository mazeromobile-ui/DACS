const express = require('express');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const sql = require('mssql');
const path = require('path');

const app = express();

// =====================
// MIDDLEWARE
// =====================
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));

// =====================
// CẤU HÌNH DATABASE
// =====================
const dbConfig = {
    server: 'localhost',
    port: 1433,
    database: 'Turn2Havion',
    user: 'sa',
    password: '123456',
    options: {
        encrypt: false,
        trustServerCertificate: true,
    }
};

// =====================
// KẾT NỐI DATABASE
// =====================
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
// API ĐĂNG KÝ
// =====================
app.post('/api/register', async (req, res) => {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
        return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin!' });
    }

    try {
        // Kiểm tra username hoặc email đã tồn tại chưa
        const check = await sql.query`
            SELECT id FROM PLAYERS 
            WHERE username = ${username} OR email = ${email}
        `;
        if (check.recordset.length > 0) {
            return res.status(400).json({ message: 'Username hoặc email đã tồn tại!' });
        }

        // Mã hóa mật khẩu
        const hashedPassword = await bcrypt.hash(password, 10);

        // Lưu vào database
        await sql.query`
            INSERT INTO PLAYERS (username, email, password_hash, total_score, created_at)
            VALUES (${username}, ${email}, ${hashedPassword}, 0, GETDATE())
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

    if (!username || !password) {
        return res.status(400).json({ message: 'Vui lòng điền đầy đủ thông tin!' });
    }

    try {
        const result = await sql.query`
            SELECT * FROM PLAYERS WHERE username = ${username}
        `;

        if (result.recordset.length === 0) {
            return res.status(400).json({ message: 'Username không tồn tại!' });
        }

        const player = result.recordset[0];
        const isMatch = await bcrypt.compare(password, player.password_hash);

        if (!isMatch) {
            return res.status(400).json({ message: 'Mật khẩu không đúng!' });
        }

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
                p.username,
                l.rank,
                l.wins,
                l.losses,
                l.score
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
// CHẠY SERVER
// =====================
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server đang chạy tại http://localhost:${PORT}`);
});