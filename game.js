// SETUP CANVAS
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

canvas.width = 800;
canvas.height = 600;

// CẤU HÌNH HEX GRID
const HEX_SIZE = 35;
const GRID_COLS = 10;
const GRID_ROWS = 8;

// VẼ 1 Ô HEX
function drawHex(x, y, color) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
        // Xoay 90 độ để hex đứng thẳng (pointy-top)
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
    ctx.lineWidth = 1.5;
    ctx.stroke();
}

// VẼ TOÀN BỘ MAP
function drawMap() {
    // Pointy-top hex
    const hexW = Math.sqrt(3) * HEX_SIZE; // chiều ngang 1 ô
    const hexH = 2 * HEX_SIZE;            // chiều dọc 1 ô

    const totalW = hexW * GRID_COLS + hexW * 0.5;
    const totalH = hexH * 0.75 * GRID_ROWS + hexH * 0.25;

    const startX = (canvas.width - totalW) / 2 + hexW / 2;
    const startY = (canvas.height - totalH) / 2 + hexH / 2;

    for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
            // Hàng lẻ thụt sang phải nửa ô
            const offset = (row % 2 === 1) ? hexW / 2 : 0;
            const x = startX + col * hexW + offset;
            const y = startY + row * hexH * 0.75;
            drawHex(x, y, '#2d6a4f');
        }
    }
}

// VÒNG LẶP GAME CHÍNH
function gameLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    requestAnimationFrame(gameLoop);
}

gameLoop();