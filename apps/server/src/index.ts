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

  // Handle client requests for MediaSoup
  socket.on('joinRoom', async (roomId, callback) => {
    // Room joining logic
    console.log(`Client joined room: ${roomId}`);

    // Create a transport for the client
    const transport = await createWebRtcTransport(router);
    callback({ transportOptions: transport });

    // Handle additional signaling events here
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected');
  });
});

(async () => {
  await createWorker();
})();

server.listen(3001, () => {
  console.log('Server is running on port 3000');
});