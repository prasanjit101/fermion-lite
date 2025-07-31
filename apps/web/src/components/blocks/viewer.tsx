"use client";

import { useEffect, useRef, useState } from "react";
import { Device } from "mediasoup-client";
import type { RtpCapabilities, Transport, Consumer } from "mediasoup-client/types";
import { io, Socket } from "socket.io-client";

interface ViewerProps {
  roomId: string;
}

export const Viewer = ({ roomId }: ViewerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const deviceRef = useRef<Device | null>(null);
  const recvTransportRef = useRef<Transport | null>(null);
  const streamRef = useRef<MediaStream>(new MediaStream());
  const consumersRef = useRef<Map<string, Consumer>>(new Map());

  useEffect(() => {
    const socket = io("http://localhost:3001");
    socketRef.current = socket;

    socket.emit('joinRoom', { username: `viewer_${Date.now()}`, roomId });

    socket.on('routerRtpCapabilities', async (routerRtpCapabilities: RtpCapabilities) => {
      const device = new Device();
      await device.load({ routerRtpCapabilities });
      deviceRef.current = device;

      socket.emit('create-transport', false, async (transportOptions: any) => {
        const transport = device.createRecvTransport(transportOptions);
        recvTransportRef.current = transport;

        transport.on('connect', ({ dtlsParameters }, callback, errback) => {
          socket.emit('connect-transport', { transportId: transport.id, dtlsParameters }, () => {
            callback();
          });
        });

        const consumeProducer = (producerId: string) => {
          console.log('Attempting to consume producer:', producerId);
          socket.emit('consume', {
            producerId,
            rtpCapabilities: deviceRef.current?.rtpCapabilities,
            transportId: transport.id
          }, async (consumerOptions: any) => {
            console.log('Received consumer options:', consumerOptions);
            if (consumerOptions.error) {
              console.error('Error consuming producer:', consumerOptions.error);
              return;
            }

            if (recvTransportRef.current && consumerOptions && !consumersRef.current.has(consumerOptions.id)) {
              try {
                const consumer = await recvTransportRef.current.consume(consumerOptions);
                consumersRef.current.set(consumer.id, consumer);
                streamRef.current.addTrack(consumer.track);
                if (videoRef.current) {
                  videoRef.current.srcObject = streamRef.current;
                }
                consumer.on('trackended', () => {
                  consumersRef.current.delete(consumer.id);
                });
                console.log('Successfully consumed producer:', producerId, 'with consumer:', consumer.id);
              } catch (error) {
                console.error('Error creating consumer:', error);
              }
            }
          });
        };

        socket.on('new-producer', (producerId: string) => {
          console.log('New producer available:', producerId);
          consumeProducer(producerId);
        });

        socket.on('existing-producers', (producerIds: string[]) => {
          console.log('Existing producers:', producerIds);
          producerIds.forEach(consumeProducer);
        });

        socket.on('producer-closed', (producerId: string) => {
            // This logic needs to be more robust. When a producer closes,
            // we should find the corresponding consumer and remove its track.
            // For now, we will just log it.
            console.log(`Producer ${producerId} closed. Need to remove the track from the stream.`);
        });

        // After transport is set up, request existing producers
        socket.emit('get-existing-producers');
      });
    });

    return () => {
      socket.disconnect();
      recvTransportRef.current?.close();
      streamRef.current.getTracks().forEach(track => track.stop());
      consumersRef.current.forEach(c => c.close());
    };
  }, [roomId]);

  return <video ref={videoRef} autoPlay playsInline className="aspect-video w-full rounded-lg border shadow-lg" />;
};