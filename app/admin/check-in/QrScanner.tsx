'use client';

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

export default function QrScanner({ onScan }: { onScan: (value: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    function stop() {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    }

    async function start() {
      if (!video) return;
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('Mở trang bằng localhost hoặc HTTPS để dùng camera. Bạn cũng có thể nhập mã vé.');
        return;
      }
      if (!context) {
        setError('Trình duyệt không đọc được hình ảnh từ camera. Vui lòng nhập mã vé.');
        return;
      }

      try {
        const camera = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (stopped) {
          camera.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = camera;
        video.srcObject = camera;
        await video.play();
        if (!stopped) scan();
      } catch {
        if (stopped) return;
        stop();
        setError('Không mở được camera. Hãy kiểm tra quyền camera hoặc nhập mã vé.');
      }
    }

    function scan() {
      if (stopped || !video || !context) return;
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && video.videoHeight) {
        const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
        const width = Math.max(1, Math.round(video.videoWidth * scale));
        const height = Math.max(1, Math.round(video.videoHeight * scale));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.drawImage(video, 0, 0, width, height);
        const frame = context.getImageData(0, 0, width, height);
        const value = jsQR(frame.data, width, height)?.data.trim();
        if (value) {
          stop();
          onScan(value);
          return;
        }
      }
      timer = setTimeout(scan, 160);
    }

    void start();
    return stop;
  }, [onScan]);

  return (
    <div className="mt-3">
      <video ref={videoRef} muted playsInline aria-label="Camera quét mã QR"
        className="aspect-video w-full max-w-md rounded-xl bg-slate-900 object-contain" hidden={Boolean(error)} />
      {error ? <p className="ft-notice is-error" role="alert">{error}</p>
        : <p className="mt-2">Đưa mã QR của vé vào giữa khung camera.</p>}
    </div>
  );
}
