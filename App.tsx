
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AppState, OcrResult, GoogleUser, BatchItem } from './types';
import CameraView from './components/CameraView';
import ProcessingState from './components/ProcessingState';
import ReviewState from './components/ReviewState';
import { performOcr } from './services/geminiService';
import { uploadToDrive, initTokenClient, isDriveConfigured } from './services/googleDriveService';
import { translations, SupportedLanguage, LANGUAGES } from './translations';

const App: React.FC = () => {
  const [uiLang, setUiLang] = useState<SupportedLanguage>(() => {
    const saved = localStorage.getItem('scribeLensUiLang');
    return (saved as SupportedLanguage) || 'en';
  });

  const [state, setState] = useState<AppState>(AppState.IDLE);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [lastStateBeforeError, setLastStateBeforeError] = useState<AppState | null>(null);
  const [tokenClient, setTokenClient] = useState<any>(null);
  const [googleUser, setGoogleUser] = useState<GoogleUser | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef<boolean>(false);

  const t = translations[uiLang];

  useEffect(() => {
    localStorage.setItem('scribeLensUiLang', uiLang);
  }, [uiLang]);

  useEffect(() => {
    try {
      const client = initTokenClient((response) => {
        if (response && response.access_token) {
          setGoogleUser({ access_token: response.access_token });
        }
      });
      if (client) setTokenClient(client);
    } catch (e) {
      console.warn("GIS initialization failed.", e);
    }
  }, []);

  const reset = useCallback(() => {
    processingRef.current = false;
    setItems([]);
    setError(null);
    setLastStateBeforeError(null);
    setState(AppState.IDLE);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, []);

  const startBatchProcess = async (newItems: BatchItem[]) => {
    if (newItems.length === 0) return;
    setItems(newItems);
    setState(AppState.PROCESSING);
    processingRef.current = true;
    const processedItems = [...newItems];

    for (let i = 0; i < processedItems.length; i++) {
        if (!processingRef.current) return;
        const item = processedItems[i];
        processedItems[i] = { ...item, status: 'processing' };
        setItems([...processedItems]);

        try {
            const ocrResult = await performOcr(item.image);
            if (!processingRef.current) return;
            processedItems[i] = { ...item, status: 'done', ocrResult, editedText: ocrResult.text };
        } catch (err: any) {
            console.error(`Error:`, err);
            if (!processingRef.current) return;
            processedItems[i] = { ...item, status: 'error', error: err.message };
        }
        setItems([...processedItems]);
    }
    if (processingRef.current) setState(AppState.REVIEWING);
  };

  const handleReProcessItem = async (id: string, newImage: string) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, image: newImage, status: 'processing' } : item));
    try {
      const ocrResult = await performOcr(newImage);
      setItems(prev => prev.map(item => item.id === id ? { ...item, status: 'done', ocrResult, editedText: ocrResult.text } : item));
    } catch (err: any) {
      setItems(prev => prev.map(item => item.id === id ? { ...item, status: 'error', error: err.message } : item));
    }
  };

  const handleUpdateItem = (id: string, text: string) => {
    setItems(prev => prev.map(item => item.id === id ? { ...item, editedText: text } : item));
  };

  const handleCapture = (base64: string) => {
    const newItem: BatchItem = { id: Date.now().toString(), image: base64, status: 'pending' };
    startBatchProcess([newItem]);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;
    const files: File[] = Array.from(fileList);
    const newItems: BatchItem[] = [];
    let filesRead = 0;
    files.forEach((file, index) => {
        const reader = new FileReader();
        reader.onloadend = () => {
            const result = reader.result as string;
            const base64String = result.split(',')[1];
            newItems.push({ id: `${Date.now()}-${index}`, image: base64String, status: 'pending' });
            filesRead++;
            if (filesRead === files.length) startBatchProcess(newItems);
        };
        reader.readAsDataURL(file);
    });
  };

  const handleDriveUploadAll = async (allReviewItems: BatchItem[]) => {
    if (!isDriveConfigured()) {
      alert("Google Drive sync is not configured. Please use the 'Download' buttons to save your notes instead.");
      return;
    }

    if (!googleUser) {
      if (tokenClient) {
        tokenClient.requestAccessToken();
      } else {
        alert("Google Identity Services could not be initialized.");
      }
      return;
    }
    
    setState(AppState.UPLOADING);
    try {
      for (let i = 0; i < allReviewItems.length; i++) {
        const item = allReviewItems[i];
        const content = item.editedText || item.ocrResult?.text;
        if (!content) continue;
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const lang = item.ocrResult?.language || 'Unknown';
        await uploadToDrive(googleUser.access_token, `ScribeLens_${lang}_${i+1}_${timestamp}.txt`, content);
      }
      setState(AppState.SUCCESS);
    } catch (err: any) {
      setLastStateBeforeError(AppState.UPLOADING);
      setError(err.message);
      setState(AppState.ERROR);
    }
  };

  const handleTryAgain = () => {
    if (lastStateBeforeError === AppState.UPLOADING) setState(AppState.REVIEWING);
    else reset();
  };

  const processedCount = items.filter(i => i.status === 'done' || i.status === 'error').length;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center p-4 md:p-8">
      <header className="w-full max-w-2xl mb-8 flex flex-col items-center pt-8">
        <div className="w-full flex justify-end mb-4">
          <select 
            value={uiLang}
            onChange={(e) => setUiLang(e.target.value as SupportedLanguage)}
            className="bg-white border border-indigo-100 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 outline-none shadow-sm"
          >
            {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code as SupportedLanguage}>{name}</option>)}
          </select>
        </div>
        <button onClick={reset} className="hover:opacity-80 transition-opacity">
          <h1 className="text-4xl font-black text-indigo-600 tracking-tighter flex items-center justify-center gap-2">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M4 5a2 2 0 00-2 2v8a2 2 0 002 2h12a2 2 0 002-2V7a2 2 0 00-2-2h-1.586a1 1 0 01-.707-.293l-1.121-1.121A2 2 0 0011.172 3H8.828a2 2 0 00-1.414.586L6.293 4.707A1 1 0 015.586 5H4zm6 9a3 3 0 100-6 3 3 0 000 6z" clipRule="evenodd" />
            </svg>
            SCRIBELENS
          </h1>
        </button>
        <p className="text-gray-500 font-medium mt-2">{t.tagline}</p>
      </header>

      <main className="w-full max-w-2xl bg-white rounded-3xl shadow-xl border border-indigo-50 p-6 md:p-10 min-h-[450px] flex flex-col justify-center overflow-hidden">
        {state === AppState.IDLE && (
          <div className="text-center py-6 animate-in fade-in zoom-in duration-500">
            <div className="bg-indigo-50 w-32 h-32 rounded-full flex items-center justify-center mx-auto mb-8 ring-8 ring-indigo-50/50">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-16 w-16 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-4">{t.digitizeTitle}</h2>
            <p className="text-gray-600 mb-10 text-lg">{t.digitizeDesc}</p>
            <div className="flex flex-col gap-4">
              <button onClick={() => setState(AppState.CAPTURING)} className="w-full px-10 py-5 bg-indigo-600 text-white rounded-2xl font-bold text-xl shadow-lg hover:bg-indigo-700 active:scale-[0.98] transition-all flex items-center justify-center gap-3 mx-auto">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                {t.useCamera}
              </button>
              <input type="file" ref={fileInputRef} onChange={handleFileUpload} accept="image/*" multiple className="hidden" />
              <button onClick={() => fileInputRef.current?.click()} className="w-full px-10 py-4 bg-white border-2 border-indigo-100 text-indigo-600 rounded-2xl font-semibold text-lg hover:bg-indigo-50 active:scale-[0.98] transition-all flex items-center justify-center gap-3 mx-auto">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                {t.uploadPhotos}
              </button>
            </div>
          </div>
        )}
        {state === AppState.CAPTURING && <CameraView onCapture={handleCapture} onCancel={() => setState(AppState.IDLE)} uiLang={uiLang} />}
        {state === AppState.PROCESSING && (
            <div className="flex flex-col items-center justify-center py-10">
                <ProcessingState uiLang={uiLang} />
                <div className="mt-4 w-full max-w-xs bg-gray-100 rounded-full h-3 overflow-hidden border border-gray-200">
                    <div className="bg-indigo-600 h-full transition-all duration-300" style={{ width: `${items.length > 0 ? (processedCount / items.length) * 100 : 0}%` }} />
                </div>
                <p className="mt-4 text-gray-600 font-bold">{t.analyzing} {Math.min(processedCount + 1, items.length)} {t.of} {items.length}...</p>
                <button onClick={reset} className="mt-12 px-6 py-3 text-red-600 bg-red-50 hover:bg-red-100 rounded-xl font-bold transition-all border border-red-100">{t.cancelRestart}</button>
            </div>
        )}
        {state === AppState.REVIEWING && items.length > 0 && (
          <ReviewState 
            items={items} 
            onSaveAll={handleDriveUploadAll} 
            onUpdateItem={handleUpdateItem} 
            onReProcess={handleReProcessItem}
            onRetake={reset} 
            uiLang={uiLang} 
          />
        )}
        {state === AppState.UPLOADING && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
             <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-6"></div>
             <h3 className="text-2xl font-bold text-gray-900">{t.syncing}</h3>
             <p className="text-gray-500 mt-2 max-w-xs">{t.syncingDesc}</p>
          </div>
        )}
        {state === AppState.SUCCESS && (
          <div className="text-center py-10 animate-in fade-in zoom-in duration-500">
            <div className="bg-green-100 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6"><svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg></div>
            <h2 className="text-3xl font-bold text-gray-900 mb-2">{t.successTitle}</h2>
            <p className="text-gray-600 mb-8 text-lg">{t.successDesc}</p>
            <button onClick={reset} className="px-10 py-4 bg-indigo-600 text-white rounded-2xl font-bold shadow-lg hover:bg-indigo-700 transition-all text-lg">{t.startNew}</button>
          </div>
        )}
        {state === AppState.ERROR && (
          <div className="text-center py-6 animate-in shake duration-500">
            <div className="bg-red-50 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 border-2 border-red-100"><svg xmlns="http://www.w3.org/2000/svg" className="h-12 w-12 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg></div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">{t.errorTitle}</h2>
            <div className="bg-red-50 p-4 rounded-xl border border-red-100 mb-8 overflow-hidden"><p className="text-red-700 text-sm font-mono break-words leading-tight">{error || "Error"}</p></div>
            <div className="flex flex-col gap-3">
              <button onClick={handleTryAgain} className="px-8 py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all">{lastStateBeforeError === AppState.UPLOADING ? t.reviewRetry : t.tryAgain}</button>
              <button onClick={reset} className="px-8 py-3 text-gray-500 font-semibold hover:text-gray-800 transition-colors">{t.startScratch}</button>
            </div>
          </div>
        )}
      </main>
      <footer className="w-full max-w-2xl mt-10 text-center"><div className="inline-flex items-center gap-4 p-4 bg-white/50 backdrop-blur rounded-2xl border border-indigo-100/30"><p className="text-xs text-indigo-700 font-bold uppercase tracking-widest">{t.poweredBy}</p></div></footer>
    </div>
  );
};

export default App;
