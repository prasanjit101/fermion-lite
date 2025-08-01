"use client";

import { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import { cn } from '@/lib/utils';

interface ViewerProps {
  roomId: string;
  producerId: string;
  className?: string;
}

export const Viewer = ({ roomId, producerId, className }: ViewerProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!roomId || !producerId) return;

    const video = videoRef.current;
    if (!video) return;

    const hls = new Hls();
    const hlsUrl = `http://localhost:3001/hls/${roomId}/${producerId}/index.m3u8`;

    const checkStream = async () => {
        try {
            const response = await fetch(hlsUrl, { method: 'HEAD' });
            if (response.ok) {
                if (Hls.isSupported()) {
                    hls.loadSource(hlsUrl);
                    hls.attachMedia(video);
                    hls.on(Hls.Events.MANIFEST_PARSED, () => {
                        video.play();
                    });
                } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
                    video.src = hlsUrl;
                    video.addEventListener('loadedmetadata', () => {
                        video.play();
                    });
                }
                return true;
            } 
        } catch (error) {
            //
        }
        return false;
    };

    const interval = setInterval(async () => {
        if (await checkStream()) {
            clearInterval(interval);
        }
    }, 2000);

    return () => {
      clearInterval(interval);
      hls.destroy();
    };
  }, [roomId, producerId]);

  return (
    <div className={cn("aspect-video w-full bg-black", className)}>
      <video ref={videoRef} className="w-full h-full" controls />
    </div>
  );
};