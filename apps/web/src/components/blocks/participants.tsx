import { useRef, useEffect } from "react";

// ParticipantsView now takes participants as prop and renders their video streams
export const ParticipantsView = ({ participants }: { participants: { id: string; stream: MediaStream }[] }) => {
    return (
      <div className="flex flex-wrap gap-4 justify-center items-center w-full mt-4" id="participant-view">
        {participants.map((participant) => (
          <ParticipantVideo key={participant.id} id={participant.id} stream={participant.stream} />
        ))}
      </div>
    );
  };
  
  // Helper component to render a video for a participant
  const ParticipantVideo = ({ id, stream }: { id: string; stream: MediaStream }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    useEffect(() => {
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.autoplay = true;
        videoRef.current.muted = id === 'local';
      }
      return () => {
        if (videoRef.current) {
          videoRef.current.srcObject = null;
        }
      };
    }, [stream, id]);
    return (
      <video
        ref={videoRef}
        className="aspect-video w-64 rounded-lg border shadow-md bg-black"
        id={id}
        playsInline
      />
    );
  };
  