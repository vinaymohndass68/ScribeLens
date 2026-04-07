
/**
 * Google Drive Service
 * Handles multipart uploads and OAuth2 token initialization.
 */

// IMPORTANT: A real Client ID from the Google Cloud Console is required for this to work.
// Widening type to string to prevent narrowing to literal and causing 'never' in logic checks
export const CLIENT_ID: string = 'YOUR_CLIENT_ID_PLACEHOLDER';

export function isDriveConfigured(): boolean {
  return CLIENT_ID !== 'YOUR_CLIENT_ID_PLACEHOLDER' && CLIENT_ID.length > 10;
}

export async function uploadToDrive(accessToken: string, filename: string, content: string): Promise<string> {
  const boundary = 'ScribeLensBoundary' + Math.random().toString(36).substring(2);
  
  // Create the metadata part
  const metadata = {
    name: filename,
    mimeType: 'text/plain',
  };

  // Construct the multipart body using Blobs to handle Unicode characters (Persian, Hindi, etc.) correctly
  const header = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`;
  const middle = `\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n`;
  const footer = `\r\n--${boundary}--`;

  // Combine parts into a single Blob
  const blob = new Blob([
    header,
    JSON.stringify(metadata),
    middle,
    content,
    footer
  ], { type: `multipart/related; boundary=${boundary}` });

  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + accessToken,
      },
      body: blob,
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    let errorMessage = 'Failed to upload to Google Drive';
    try {
      const errorJson = JSON.parse(errorText);
      errorMessage = errorJson.error?.message || errorMessage;
    } catch (e) {
      errorMessage = errorText || errorMessage;
    }
    throw new Error(errorMessage);
  }

  const data = await response.json();
  return data.id;
}

export function initTokenClient(callback: (tokenResponse: any) => void) {
  if (typeof (window as any).google === 'undefined' || !isDriveConfigured()) return null;
  
  return (window as any).google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: 'https://www.googleapis.com/auth/drive.file',
    callback: callback,
  });
}