import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

export const size = { width: 64, height: 64 };
export const contentType = 'image/png';

export default async function Icon() {
  const logo = await readFile(join(process.cwd(), 'public', 'funtrip-brand.png'));
  return new ImageResponse(
    <div style={{ display: 'flex', width: '100%', height: '100%', borderRadius: 12, overflow: 'hidden' }}>
      {/* ImageResponse draws the brand mark from the current Funtrip logo. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`data:image/png;base64,${logo.toString('base64')}`}
        alt=""
        width={600}
        height={337.5}
        style={{ position: 'absolute', left: -210, top: -137 }}
      />
    </div>,
    size,
  );
}
