import "dotenv/config";
import cors from "cors";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import { createWorker, router } from "./mediasoup";
import path from 'path';
import { fileURLToPath } from 'url';
import { createWebRtcTransport } from "./webrtc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const hlsPath = path.join(__dirname, '..', 'public', 'hls');

const app = express();
const server = http.createServer(app);
app.use(express.static('public'));
app.use(cors());

app.use(express.json());

app.get("/healthz", (_req, res) => {
  res.status(200).send("OK");
});

const io = new Server(server);

io.on('connection', (socket) => {
  console.log('New client connected');


  socket.on('joinRoom', async ({ username, roomId }) => {
    console.log(`${username} is joining room: ${roomId}`);
    // Create or join room logic
    socket.join(roomId);
    io.to(roomId).emit('roomJoined', { username, roomId });


    socket.on('newParticipant', ({ id, stream }) => {
      socket.to(roomId).emit('newParticipant', { id, stream });
    });

    socket.on('leaveRoom', ({ username, roomId }) => {
      socket.leave(roomId);
      socket.to(roomId).emit('participantLeft', username);
    });

    socket.on('disconnect', () => {
      console.log('Client disconnected');
    });
  });
});

(async () => {
  await createWorker();
})();

server.listen(3001, () => {
  console.log('Server is running on port 3000');
});