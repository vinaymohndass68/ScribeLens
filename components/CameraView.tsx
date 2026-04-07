
import React, { useRef, useEffect, useState, useCallback } from 'react';
import { translations, SupportedLanguage } from '../translations';

interface CameraViewProps {
  onCapture: (base64: string) => void;
  onCancel: () => void;
  uiLang: SupportedLanguage;
}

const CameraView: React.FC<CameraViewProps> = ({ onCapture, onCancel, uiLang }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  const t = translations[uiLang];

  const startCamera = useCallback(async () => {
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err) {
      setError(t.cameraError);
      console.error(err);
    }
  }, [t.cameraError]);

  useEffect(() => {
    startCamera();
    return () => {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }
    };
  }, [startCamera]);

  const capture = () => {
    if (videoRef.current && canvasRef.current) {
      const context = canvasRef.current.getContext('2d');
      if (context) {
        canvasRef.current.width = videoRef.current.videoWidth;
        canvasRef.current.height = videoRef.current.videoHeight;
        context.drawImage(videoRef.current, 0, 0);
        const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.8);
        const base64 = dataUrl.split(',')[1];
        onCapture(base64);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-between">
      {error ? (
        <div className="flex-1 flex items-center justify-center p-6 text-center text-white">
          <div>
            <p className="mb-4 text-red-400">{error}</p>
            <button 
              onClick={onCancel}
              className="px-6 py-2 bg-white text-black rounded-full font-medium"
            >
              {t.back}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="relative w-full flex-1 flex items-center justify-center overflow-hidden">
            <video 
              ref={videoRef} 
              autoPlay 
              playsInline 
              className="w-full h-full object-cover"
            />
            {/* Viewfinder Frame */}
            <div className="absolute inset-0 pointer-events-none border-[30px] border-black/30 flex items-center justify-center">
              <div className="w-[80%] h-[60%] border-2 border-white/50 rounded-lg shadow-[0_0_0_100vw_rgba(0,0,0,0.4)]"></div>
            </div>
          </div>

          <div className="w-full p-8 flex items-center justify-between bg-black/90 text-white">
            <button 
              onClick={onCancel}
              className="w-12 h-12 flex items-center justify-center rounded-full hover:bg-white/10"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <button 
              onClick={capture}
              className="w-20 h-20 bg-white rounded-full flex items-center justify-center border-4 border-gray-400 shadow-xl active:scale-95 transition-transform"
            >
              <div className="w-16 h-16 bg-white rounded-full border-2 border-black/10"></div>
            </button>

            <div className="w-12 h-12"></div> {/* Spacer for symmetry */}
          </div>
          <canvas ref={canvasRef} className="hidden" />
        </>
      )}
    </div>
  );
};

export default CameraView;
