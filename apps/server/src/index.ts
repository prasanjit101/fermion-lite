import "dotenv/config";
import cors from "cors";
import express from "express";
import http from "http";
import { Server, Socket } from "socket.io";
import { createWorker, router } from "./mediasoup";
import { createWebRtcTransport } from "./webrtc";
import type { types } from "mediasoup";
import { startHlsRecorder, stopHlsRecorder } from "./hls";
import fs from "fs";
import path from "path";

const app = express();
const server = http.createServer(app);
app.use(cors());
app.use(express.static('public'));
app.use(express.json());

app.get("/healthz", (_req, res) => {
  res.status(200).send("OK");
});

const io = new Server(server, {
  cors: { origin: "*" }
});

// Data structures to manage rooms, producers, and transports
const rooms = new Map<string, { sockets: Set<string>, producers: Set<string> }>();
const transports = new Map<string, types.Transport>();
const producers = new Map<string, types.Producer>();
const socketToRoom = new Map<string, string>();

const cleanupSocket = (socketId: string) => {
    const roomId = socketToRoom.get(socketId);
    if (!roomId) return;

    socketToRoom.delete(socketId);
    const room = rooms.get(roomId);
    if (!room) return;

    room.sockets.delete(socketId);

    // Clean up HLS files for this room
    const hlsPath = path.join(process.cwd(), 'public', 'hls');
    const roomHlsPath = path.join(hlsPath, roomId);
    if (fs.existsSync(roomHlsPath)) {
        fs.rmSync(roomHlsPath, { recursive: true });
    }

    if (room.sockets.size === 0) {
        // If no one is left, clean up all producers for this room
        console.log(`Room ${roomId} is empty, closing all producers.`);
        room.producers.forEach(producerId => {
            producers.get(producerId)?.close();
            producers.delete(producerId);
        });
        rooms.delete(roomId);
        stopHlsRecorder(roomId);
    } else {
        // If others are left, check if this socket was a producer
        // we don't directly map socket to producer so the producer's 'close' event is the most reliable way to handle this
    }
    console.log(`Cleaned up socket ${socketId} from room ${roomId}`);
};

io.on('connection', (socket: Socket) => {
    console.log('New client connected:', socket.id);

    socket.emit('routerRtpCapabilities', router.rtpCapabilities);

    socket.on('joinRoom', ({ username, roomId }) => {
        console.log(`${username} (${socket.id}) is joining room: ${roomId}`);
        socket.join(roomId);
        socketToRoom.set(socket.id, roomId);

        if (!rooms.has(roomId)) {
            rooms.set(roomId, { sockets: new Set(), producers: new Set() });
        }
        rooms.get(roomId)!.sockets.add(socket.id);

      // Don't immediately send existing producers - let the client request them when ready
      console.log(`${username} joined room ${roomId}`);
    });

    socket.on('create-transport', async (isProducer, callback) => {
        try {
            const { transport, params } = await createWebRtcTransport(router);
            transports.set(transport.id, transport);
            transport.observer.on('close', () => transports.delete(transport.id));
            console.log(`Transport created (${isProducer ? 'send' : 'recv'}):`, transport.id);
            callback(params);
        } catch (err) {
            console.error('Error creating transport:', err);
            callback({ error: (err as Error).message });
        }
    });

    socket.on('connect-transport', async ({ transportId, dtlsParameters }, callback) => {
        const transport = transports.get(transportId);
        if (!transport) {
            return callback({ error: 'transport not found' });
        }
        await transport.connect({ dtlsParameters });
        callback({ connected: true });
    });

    socket.on('produce', async ({ kind, rtpParameters, transportId }, callback) => {
        const roomId = socketToRoom.get(socket.id);
        const transport = transports.get(transportId);
        if (!roomId || !transport) {
            return callback({ error: 'room or transport not found' });
        }

        const producer = await transport.produce({ kind, rtpParameters });
        producers.set(producer.id, producer);
        rooms.get(roomId)!.producers.add(producer.id);

        producer.observer.on('close', () => {
            console.log(`Producer ${producer.id} closed`);
            producers.delete(producer.id);
            const room = rooms.get(roomId);
            if (room) {
                room.producers.delete(producer.id);
                io.to(roomId).emit('producer-closed', producer.id);
            }
        });

        const roomProducers = Array.from(rooms.get(roomId)!.producers).map(id => producers.get(id)!).filter(p => p);
        const videoProducer = roomProducers.find(p => p.kind === 'video');
        const audioProducer = roomProducers.find(p => p.kind === 'audio');

        if (videoProducer) {
            await startHlsRecorder(router, videoProducer, audioProducer, roomId);
        }

        console.log(`Producer ${producer.id} created in room ${roomId}`);
        socket.to(roomId).emit('new-producer', producer.id);
        callback({ id: producer.id });
    });

    socket.on('consume', async ({ rtpCapabilities, producerId, transportId }, callback) => {
        const transport = transports.get(transportId);
        if (!producers.has(producerId) || !transport) {
            return callback({ error: 'producer or transport not found' });
        }

        if (!router.canConsume({ producerId, rtpCapabilities })) {
            return callback({ error: 'cannot consume' });
        }

        const consumer = await transport.consume({
            producerId,
            rtpCapabilities,
            paused: false,
        });

        console.log('Consumer created:', consumer.id);

      callback({
        id: consumer.id,
        producerId: consumer.producerId,
        kind: consumer.kind,
        rtpParameters: consumer.rtpParameters
      });
    });

  socket.on('get-existing-producers', () => {
    const roomId = socketToRoom.get(socket.id);
    if (!roomId) return;

    const room = rooms.get(roomId);
    if (!room) return;

    const producerIds = Array.from(room.producers);
    if (producerIds.length > 0) {
      console.log(`Sending existing producers to ${socket.id}:`, producerIds);
      socket.emit('existing-producers', producerIds);
    }
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
        cleanupSocket(socket.id);
    });
});

(async () => {
    await createWorker();
})();

server.listen(3001, () => {
    console.log('Server is running on port 3001');
});
