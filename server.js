const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const roomSpeakers = {}; // Melacak siapa yang bicara { "CH-01": "socket_id" }
const users = {};        // Melacak nama user { "socket_id": "Callsign" }

io.on('connection', (socket) => {
    
    // 1. User melakukan Login/Set Callsign
    socket.on('set-username', (username) => {
        users[socket.id] = username;
        console.log(`[LOGIN] ${username} (${socket.id}) terhubung.`);
    });

    socket.on('join-channel', (channelName) => {
        if (!users[socket.id]) return; // Cegah user tak bernama masuk

        Array.from(socket.rooms).forEach(room => {
            if (room !== socket.id) socket.leave(room);
        });

        socket.join(channelName);
        socket.currentRoom = channelName;
        console.log(`[CHANNEL] ${users[socket.id]} masuk ke ${channelName}`);
        
        socket.to(channelName).emit('user-joined', socket.id);
        
        if (roomSpeakers[channelName]) {
            // Beritahu user baru siapa yang SEDANG bicara saat ini (beserta namanya)
            const speakerId = roomSpeakers[channelName];
            socket.emit('speaker-active', { id: speakerId, name: users[speakerId] });
        }
    });

    // 2. Logika Mutex (PTT) dengan Nama
    socket.on('request-mic', () => {
        const room = socket.currentRoom;
        if (!room || !users[socket.id]) return;

        if (!roomSpeakers[room]) {
            roomSpeakers[room] = socket.id;
            // Kirim ID dan Nama ke semua orang di room
            io.to(room).emit('speaker-active', { id: socket.id, name: users[socket.id] });
        }
    });

    socket.on('release-mic', () => {
        const room = socket.currentRoom;
        if (roomSpeakers[room] === socket.id) {
            delete roomSpeakers[room];
            io.to(room).emit('speaker-clear');
        }
    });

    // 3. WebRTC Signaling
    socket.on('signal', (data) => {
        io.to(data.to).emit('signal', { from: socket.id, signal: data.signal });
    });

    socket.on('disconnect', () => {
        const username = users[socket.id] || "Unknown";
        console.log(`[LOGOUT] ${username} terputus.`);
        
        if (socket.currentRoom && roomSpeakers[socket.currentRoom] === socket.id) {
            delete roomSpeakers[socket.currentRoom];
            io.to(socket.currentRoom).emit('speaker-clear');
        }
        delete users[socket.id]; // Hapus dari buku tamu
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server GOLD berjalan di port ${PORT}`));