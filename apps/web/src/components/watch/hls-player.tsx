"use client";

import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Play, Pause, Volume2, VolumeX } from "lucide-react";

interface HlsPlayerProps {
  roomId: string;
  serverUrl?: string;
}

export function HlsPlayer({ roomId, serverUrl = "http://localhost:3001" }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isLive, setIsLive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isWaiting, setIsWaiting] = useState(true);

  const hlsUrl = `${serverUrl}/hls/${roomId}/index.m3u8`;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const initializeHls = () => {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: false,
          lowLatencyMode: true,
          backBufferLength: 30,
        });

        hlsRef.current = hls;

        hls.loadSource(hlsUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          console.log("HLS manifest loaded");
          setIsWaiting(false);
          setIsLive(true);
          setError(null);
        });

        hls.on(Hls.Events.ERROR, (event, data) => {
          console.error("HLS error:", data);
          if (data.fatal) {
            switch (data.type) {
              case Hls.ErrorTypes.NETWORK_ERROR:
                console.error("Network error details:", data.details);
                if (data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR) {
                  setError("Stream not found - check if the room ID is correct and streaming is active");
                } else {
                  setError("Network error - stream may not be available yet");
                }
                setIsLive(false);
                // Retry after a few seconds
                setTimeout(() => {
                  if (hlsRef.current) {
                    console.log("Retrying HLS connection...");
                    hlsRef.current.startLoad();
                  }
                }, 3000);
                break;
              case Hls.ErrorTypes.MEDIA_ERROR:
                setError("Media error occurred - trying to recover");
                hls.recoverMediaError();
                break;
              default:
                setError(`Stream error: ${data.details || 'Unknown error'}`);
                break;
            }
          } else {
            // Non-fatal errors
            console.warn("Non-fatal HLS error:", data.details);
          }
        });

        hls.on(Hls.Events.FRAG_LOADED, () => {
          if (!isLive) {
            setIsLive(true);
            setIsWaiting(false);
            setError(null);
          }
        });

      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Safari native HLS support
        video.src = hlsUrl;
        video.addEventListener("loadedmetadata", () => {
          setIsWaiting(false);
          setIsLive(true);
          setError(null);
        });
        video.addEventListener("error", () => {
          setError("Stream not available");
          setIsLive(false);
        });
      } else {
        setError("HLS not supported in this browser");
      }
    };

    // Initial load
    initializeHls();

    // Auto-refresh for waiting streams
    const refreshInterval = setInterval(() => {
      if (!isLive && !error) {
        console.log("Refreshing HLS manifest...");
        if (hlsRef.current) {
          hlsRef.current.loadSource(hlsUrl);
        } else {
          initializeHls();
        }
      }
    }, 5000);

    return () => {
      clearInterval(refreshInterval);
      if (hlsRef.current) {
        hlsRef.current.destroy();
      }
    };
  }, [roomId, hlsUrl, isLive, error]);

  const togglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;

    try {
      if (isPlaying) {
        video.pause();
        setIsPlaying(false);
      } else {
        await video.play();
        setIsPlaying(true);
      }
    } catch (err) {
      console.error("Play/pause error:", err);
      setError("Failed to play video");
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;

    video.muted = !video.muted;
    setIsMuted(video.muted);
  };

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <div className="relative bg-black rounded-lg overflow-hidden">
        <video
          ref={videoRef}
          className="w-full aspect-video"
          controls={false}
          muted={isMuted}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
        />
        
        {/* Overlay for waiting/error states */}
        {(isWaiting || error) && (
          <div className="absolute inset-0 bg-black/80 flex items-center justify-center">
            <div className="text-center text-white p-6">
              {isWaiting && !error && (
                <>
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4"></div>
                  <p className="text-xl mb-2">Waiting for stream...</p>
                  <p className="text-sm opacity-70">Room: {roomId}</p>
                </>
              )}
              {error && (
                <>
                  <p className="text-xl mb-2 text-red-400">⚠️ {error}</p>
                  <p className="text-sm opacity-70">Room: {roomId}</p>
                </>
              )}
            </div>
          </div>
        )}

        {/* Live indicator */}
        {isLive && !error && (
          <div className="absolute top-4 left-4 bg-red-600 text-white px-3 py-1 rounded-full text-sm font-medium">
            🔴 LIVE
          </div>
        )}

        {/* Controls */}
        {isLive && !error && (
          <div className="absolute bottom-4 left-4 right-4 flex items-center gap-4">
            <Button
              onClick={togglePlay}
              variant="secondary"
              size="sm"
              className="bg-black/60 hover:bg-black/80"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </Button>
            
            <Button
              onClick={toggleMute}
              variant="secondary"
              size="sm"
              className="bg-black/60 hover:bg-black/80"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </Button>

            <div className="flex-1" />
            
            <div className="text-white text-sm bg-black/60 px-2 py-1 rounded">
              Room: {roomId}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
} 