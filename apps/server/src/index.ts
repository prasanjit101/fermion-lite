import "dotenv/config";
import cors from "cors";
import express from "express";
import http from "http";
import { Server, Socket } from "socket.io";
import { createWorker, router } from "./mediasoup";
import { createWebRtcTransport } from "./webrtc";
import type { types } from "mediasoup";
import { startHlsRecorder, stopHlsRecorder, getProducers } from "./hls";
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

app.get('/rooms/:roomId/producers', (req, res) => {
    const { roomId } = req.params;
    const producers = getProducers(roomId);
    res.json(producers);
});

const io = new Server(server, {
  cors: { origin: "*" }
});

// Data structures to manage rooms, producers, and transports
const rooms = new Map<string, { sockets: Set<string>, producers: Map<string, { video?: types.Producer, audio?: types.Producer }> }>();
const transports = new Map<string, types.Transport>();
const socketToRoom = new Map<string, string>();

const cleanupSocket = (socketId: string) => {
    const roomId = socketToRoom.get(socketId);
    if (!roomId) return;

    socketToRoom.delete(socketId);
    const room = rooms.get(roomId);
    if (!room) return;

    room.sockets.delete(socketId);

    const producerInfo = room.producers.get(socketId);
    if (producerInfo) {
        if (producerInfo.video) {
            stopHlsRecorder(roomId, producerInfo.video.id);
            producerInfo.video.close();
        }
        if (producerInfo.audio) {
            producerInfo.audio.close();
        }
        room.producers.delete(socketId);
    }

    if (room.sockets.size === 0) {
        console.log(`Room ${roomId} is empty, closing the room.`);
        rooms.delete(roomId);
        const roomHlsPath = path.join(process.cwd(), 'public', 'hls', roomId);
        if (fs.existsSync(roomHlsPath)) {
            fs.rmSync(roomHlsPath, { recursive: true });
        }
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
            rooms.set(roomId, { sockets: new Set(), producers: new Map() });
        }
        rooms.get(roomId)!.sockets.add(socket.id);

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
        const room = rooms.get(roomId)!;
        if (!room.producers.has(socket.id)) {
            room.producers.set(socket.id, {});
        }
        const producerInfo = room.producers.get(socket.id)!;
        if (kind === 'video') {
            producerInfo.video = producer;
        } else if (kind === 'audio') {
            producerInfo.audio = producer;
        }

        producer.observer.on('close', () => {
            console.log(`Producer ${producer.id} closed`);
            const producerInfo = room.producers.get(socket.id);
            if (producerInfo) {
                if (kind === 'video') producerInfo.video = undefined;
                if (kind === 'audio') producerInfo.audio = undefined;
                if (!producerInfo.video && !producerInfo.audio) {
                    room.producers.delete(socket.id);
                }
            }
            io.to(roomId).emit('producer-closed', producer.id);
        });

        if (producerInfo.video) {
            await startHlsRecorder(router, producerInfo.video, producerInfo.audio, roomId);
        }

        console.log(`Producer ${producer.id} created in room ${roomId}`);
        socket.to(roomId).emit('new-producer', producer.id);
        callback({ id: producer.id });
    });

    socket.on('consume', async ({ rtpCapabilities, producerId, transportId }, callback) => {
        const transport = transports.get(transportId);
        let producerToConsume: types.Producer | undefined;

        // Find the producer with the given ID
        for (const [_, producerInfo] of rooms.get(socketToRoom.get(socket.id)!)!.producers) {
            if (producerInfo.video?.id === producerId) {
                producerToConsume = producerInfo.video;
                break;
            }
            if (producerInfo.audio?.id === producerId) {
                producerToConsume = producerInfo.audio;
                break;
            }
        }

        if (!producerToConsume || !transport) {
            return callback({ error: 'producer or transport not found' });
        }

        if (!router.canConsume({ producerId: producerToConsume.id, rtpCapabilities })) {
            return callback({ error: 'cannot consume' });
        }

        const consumer = await transport.consume({
            producerId: producerToConsume.id,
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

        const producerIds: string[] = [];
        room.producers.forEach(p => {
            if (p.video) producerIds.push(p.video.id);
            if (p.audio) producerIds.push(p.audio.id);
        });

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
