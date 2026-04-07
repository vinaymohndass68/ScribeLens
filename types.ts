
export enum AppState {
  IDLE = 'IDLE',
  CAPTURING = 'CAPTURING',
  PROCESSING = 'PROCESSING',
  REVIEWING = 'REVIEWING',
  UPLOADING = 'UPLOADING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR'
}

export interface OcrResult {
  text: string;
  language: string;
  confidence: string;
}

export interface BatchItem {
  id: string;
  image: string; // base64
  status: 'pending' | 'processing' | 'done' | 'error';
  ocrResult?: OcrResult;
  editedText?: string;
  error?: string;
}

export interface GoogleUser {
  access_token: string;
  email?: string;
}
