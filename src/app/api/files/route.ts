import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs/promises';
import path from 'path';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');

async function ensureUploadDir() {
  try {
    await fs.access(UPLOAD_DIR);
  } catch {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
  }
}

export async function GET() {
  try {
    await ensureUploadDir();
    const files = await fs.readdir(UPLOAD_DIR);
    const csvFiles = files.filter((file) => file.toLowerCase().endsWith('.csv'));

    const fileDetails = await Promise.all(
      csvFiles.map(async (filename) => {
        const stats = await fs.stat(path.join(UPLOAD_DIR, filename));
        return {
          name: filename,
          size: stats.size,
          uploadedAt: stats.mtime.toISOString(),
        };
      })
    );

    // Sort newest first
    fileDetails.sort(
      (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
    );

    return NextResponse.json({ files: fileDetails });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to list uploaded files' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureUploadDir();
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    if (!file.name.toLowerCase().endsWith('.csv')) {
      return NextResponse.json(
        { error: 'Only .csv files are allowed' },
        { status: 400 }
      );
    }

    // Sanitize filename and prepend timestamp to avoid overwriting collisions
    const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const savedName = `${Date.now()}-${cleanName}`;
    const filePath = path.join(UPLOAD_DIR, savedName);

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    await fs.writeFile(filePath, buffer);

    return NextResponse.json({
      message: 'File uploaded successfully',
      filename: savedName,
    });
  } catch (error) {
    return NextResponse.json(
      { error: 'Failed to upload file' },
      { status: 500 }
    );
  }
}