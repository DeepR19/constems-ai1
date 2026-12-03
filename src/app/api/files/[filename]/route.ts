import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';
import { parseCSV } from '@/lib/csvParser';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

function getSafeFilePath(filename: string): string | null {
  const safeName = path.basename(filename);
  if (safeName !== filename || !safeName.toLowerCase().endsWith('.csv')) {
    return null;
  }
  return path.join(UPLOAD_DIR, safeName);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await context.params;
    const filePath = getSafeFilePath(decodeURIComponent(filename));

    if (!filePath) {
      return NextResponse.json({ error: 'Invalid filename' }, { status: 400 });
    }

    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = parseCSV(content);

    return NextResponse.json({
      filename,
      ...parsed,
    });
  } catch {
    return NextResponse.json({ error: 'File not found' }, { status: 404 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  try {
    const { filename } = await context.params;
    const filePath = getSafeFilePath(decodeURIComponent(filename));

    if (!filePath) {
      return NextResponse.json({ error: 'Invalid filename' }, { status: 400 });
    }

    await fs.unlink(filePath);
    return NextResponse.json({ message: 'File deleted' });
  } catch {
    return NextResponse.json(
      { error: 'Failed to delete file' },
      { status: 500 }
    );
  }
}