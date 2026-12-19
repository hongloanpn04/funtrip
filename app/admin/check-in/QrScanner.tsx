'use client';

import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

// Khung camera: tỉ lệ 16:9, rộng tối đa 448px, bo góc, nền tối.
const VIDEO_STYLE = {
  aspectRatio: '16 / 9',
  width: '100%',
  maxWidth: 448,
  borderRadius: 12,
  backgroundColor: '#0f172b',
  objectFit: 'contain',
} as const;

interface QrScannerProps {
  onScan: (value: string) => void; // gọi khi đọc được mã QR (nội dung đã bỏ khoảng trắng hai đầu)
}

// Mở camera sau, đọc từng khung hình để tìm mã QR vé. Đọc được thì tắt camera và báo ra ngoài.
export default function QrScanner({ onScan }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Canvas ẩn để lấy dữ liệu điểm ảnh từ khung hình camera.
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });

    // Dừng quét và tắt camera.
    function stop() {
      stopped = true;
      clearTimeout(timer);
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
      }
      if (video) {
        video.srcObject = null;
      }
    }

    // Xin quyền và mở camera (chỉ chạy được trên localhost hoặc HTTPS).
    async function start() {
      if (!video) {
        return;
      }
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
        // Đã rời trang trong lúc chờ quyền camera: tắt camera vừa mở.
        if (stopped) {
          for (const track of camera.getTracks()) {
            track.stop();
          }
          return;
        }
        stream = camera;
        video.srcObject = camera;
        await video.play();
        if (!stopped) {
          scan();
        }
      } catch {
        if (stopped) {
          return;
        }
        stop();
        setError('Không mở được camera. Hãy kiểm tra quyền camera hoặc nhập mã vé.');
      }
    }

    // Đọc một khung hình; chưa thấy mã QR thì 160ms sau đọc tiếp.
    function scan() {
      if (stopped || !video || !context) {
        return;
      }
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && video.videoHeight) {
        // Thu nhỏ khung hình để cạnh dài nhất tối đa 720px cho nhanh.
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
    <div style={{ marginTop: 12 }}>
      <video ref={videoRef} muted playsInline aria-label="Camera quét mã QR"
        style={VIDEO_STYLE} hidden={Boolean(error)} />
      {error ? <p className="ft-notice is-error" role="alert">{error}</p>
        : <p style={{ marginTop: 8 }}>Đưa mã QR của vé vào giữa khung camera.</p>}
    </div>
  );
}
