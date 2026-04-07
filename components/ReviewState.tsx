
import React, { useState, useEffect, useRef } from 'react';
import { BatchItem } from '../types';
import { translateText, proofreadText } from '../services/geminiService';
import { translations, SupportedLanguage } from '../translations';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

interface ReviewStateProps {
  items: BatchItem[];
  onSaveAll: (items: BatchItem[]) => void;
  onRetake: () => void;
  onUpdateItem: (id: string, text: string) => void;
  onReProcess: (id: string, newImage: string) => void;
  uiLang: SupportedLanguage;
}

const OCR_LANGUAGES = [
  "English", "Spanish", "French", "German", "Chinese", "Japanese", 
  "Korean", "Portuguese", "Italian", "Russian", "Arabic", "Hindi", "Maithili", "Tamil", "Persian"
];

const ReviewState: React.FC<ReviewStateProps> = ({ items, onSaveAll, onRetake, onUpdateItem, onReProcess, uiLang }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const currentItem = items[activeIndex];
  const [localText, setLocalText] = useState(currentItem?.editedText || '');
  const [targetLang, setTargetLang] = useState("English");
  const [isTranslating, setIsTranslating] = useState(false);
  const [isProofreading, setIsProofreading] = useState(false);
  const [proposedText, setProposedText] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);

  // Cropping State
  const [isCropping, setIsCropping] = useState(false);
  const [cropBox, setCropBox] = useState({ x: 10, y: 10, w: 80, h: 80 }); // Percentages
  const cropImgRef = useRef<HTMLImageElement>(null);
  const [dragType, setDragType] = useState<string | null>(null);

  const t = translations[uiLang];
  const isRtl = uiLang === 'fa';

  useEffect(() => {
    setLocalText(items[activeIndex]?.editedText || '');
    setProposedText(null);
  }, [activeIndex, items]);

  const handleTextChange = (val: string) => {
    setLocalText(val);
    onUpdateItem(currentItem.id, val);
  };

  const getFontForLanguage = (langName?: string) => {
    const l = langName?.toLowerCase() || '';
    if (l.includes('persian') || l.includes('arabic') || l.includes('farsi')) return '"Noto Sans Arabic", sans-serif';
    if (l.includes('hindi') || l.includes('maithili') || l.includes('devanagari')) return '"Noto Sans Devanagari", sans-serif';
    if (l.includes('tamil')) return '"Noto Sans Tamil", sans-serif';
    return '"Inter", sans-serif';
  };

  // --- Cropping Logic ---
  const handleStartCrop = () => setIsCropping(true);
  
  const handleCropMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!dragType || !cropImgRef.current) return;
    const rect = cropImgRef.current.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    const px = ((clientX - rect.left) / rect.width) * 100;
    const py = ((clientY - rect.top) / rect.height) * 100;

    setCropBox(prev => {
      let next = { ...prev };
      if (dragType === 'move') {
          // Simplified move: snap center to pointer
          next.x = Math.max(0, Math.min(100 - prev.w, px - prev.w/2));
          next.y = Math.max(0, Math.min(100 - prev.h, py - prev.h/2));
      } else if (dragType === 'tl') {
        next.w = prev.w + (prev.x - px);
        next.h = prev.h + (prev.y - py);
        next.x = px;
        next.y = py;
      } else if (dragType === 'br') {
        next.w = px - prev.x;
        next.h = py - prev.y;
      }
      // Constrain
      next.x = Math.max(0, next.x);
      next.y = Math.max(0, next.y);
      next.w = Math.max(10, Math.min(100 - next.x, next.w));
      next.h = Math.max(10, Math.min(100 - next.y, next.h));
      return next;
    });
  };

  const applyCrop = () => {
    if (!cropImgRef.current) return;
    const canvas = document.createElement('canvas');
    const img = cropImgRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scaleX = img.naturalWidth / 100;
    const scaleY = img.naturalHeight / 100;
    
    canvas.width = (cropBox.w * scaleX);
    canvas.height = (cropBox.h * scaleY);

    ctx.drawImage(
      img,
      cropBox.x * scaleX, cropBox.y * scaleY, 
      cropBox.w * scaleX, cropBox.h * scaleY,
      0, 0, canvas.width, canvas.height
    );

    const croppedBase64 = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
    onReProcess(currentItem.id, croppedBase64);
    setIsCropping(false);
  };

  // --- End Cropping Logic ---

  const handleTranslate = async () => {
    if (!localText.trim()) return;
    setIsTranslating(true);
    try {
      const translated = await translateText(localText, targetLang);
      handleTextChange(translated);
    } catch (error) {
      console.error(error);
      alert("Translation failed.");
    } finally {
      setIsTranslating(false);
    }
  };

  const handleProofread = async () => {
    if (!localText.trim()) return;
    setIsProofreading(true);
    try {
      const corrected = await proofreadText(localText);
      setProposedText(corrected);
    } catch (error) {
      console.error(error);
      alert("Proofreading failed.");
    } finally {
      setIsProofreading(false);
    }
  };

  const handleDownloadDoc = () => {
    if (!localText) return;
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const lang = currentItem.ocrResult?.language || 'Note';
    const filename = `ScribeLens_${lang}_${activeIndex + 1}_${timestamp}.doc`;
    const isLangRtl = lang?.toLowerCase().includes('persian') || lang?.toLowerCase().includes('arabic');
    const selectedFont = getFontForLanguage(lang);
    
    const htmlContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic&family=Noto+Sans+Devanagari&family=Noto+Sans+Tamil&display=swap');
          body { direction: ${isLangRtl ? 'rtl' : 'ltr'}; font-family: ${selectedFont}; padding: 20px; }
        </style>
      </head>
      <body><p style="white-space: pre-wrap;">${localText.replace(/\n/g, '<br>')}</p></body>
      </html>
    `;
    const blob = new Blob(['\ufeff', htmlContent], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAll = () => {
    const combinedText = items
      .map((item, idx) => `--- Note ${idx + 1} (${item.ocrResult?.language || 'Unknown'}) ---\n\n${item.editedText || item.ocrResult?.text || ''}`)
      .join('\n\n\n');
    const blob = new Blob(['\ufeff', combinedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ScribeLens_Batch_${new Date().getTime()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getConfidenceLabel = (conf: string) => {
    if (conf === 'High') return t.confidenceHigh;
    if (conf === 'Medium') return t.confidenceMedium;
    return t.confidenceLow;
  };

  const getConfidenceColor = (conf?: string) => {
    if (conf === 'High') return 'bg-emerald-50 text-emerald-700 border-emerald-100';
    if (conf === 'Medium') return 'bg-amber-50 text-amber-700 border-amber-100';
    return 'bg-rose-50 text-rose-700 border-rose-100';
  };

  return (
    <div className={`space-y-6 animate-in slide-in-from-bottom-4 duration-500 ${isRtl ? 'rtl' : ''}`}>
      {/* Header Info */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <h2 className="text-2xl font-black text-gray-900 leading-tight">
            {t.reviewTitle} <span className="text-indigo-600">#{activeIndex + 1}</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <div className="px-3 py-1 bg-white border border-gray-200 text-gray-700 text-sm font-bold rounded-full shadow-sm">
              {currentItem.ocrResult?.language || 'Unknown'}
            </div>
            <div className={`px-3 py-1 border text-sm font-bold rounded-full shadow-sm ${getConfidenceColor(currentItem.ocrResult?.confidence)}`}>
              {getConfidenceLabel(currentItem.ocrResult?.confidence || '')}
            </div>
          </div>
        </div>
        
        <button onClick={() => window.confirm(t.restartConfirm) && onRetake()} className="flex-shrink-0 flex items-center gap-2 px-4 py-2.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-2xl transition-all font-bold text-sm border border-red-100">
           <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
           {t.restart}
        </button>
      </div>

      {/* Main Review Section: Image + Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Left: Image Preview & Cropping */}
          <div className="space-y-4">
             <div className="relative group aspect-[3/4] rounded-3xl overflow-hidden border-4 border-white shadow-xl bg-gray-100">
                {currentItem.status === 'processing' ? (
                  <div className="absolute inset-0 z-10 bg-white/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4"></div>
                    <p className="font-bold text-indigo-600">Re-analyzing...</p>
                  </div>
                ) : null}
                <img src={`data:image/jpeg;base64,${currentItem.image}`} className="w-full h-full object-cover" alt="Captured note" />
                <button 
                  onClick={handleStartCrop}
                  className="absolute bottom-4 left-4 right-4 py-3 bg-black/60 hover:bg-black/80 backdrop-blur text-white rounded-2xl font-bold flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-all active:scale-95"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.121 14.121L19 19m-7-7l7-7m-7 7l-2.879 2.879M12 12L9.121 9.121m0 5.758L5 19m0-14l4.121 4.121" /></svg>
                  Crop & Refine OCR
                </button>
             </div>

             {/* Thumbnails */}
             <div className="flex items-center gap-2 overflow-x-auto py-2 no-scrollbar">
                {items.map((item, idx) => (
                  <button key={item.id} onClick={() => setActiveIndex(idx)} className={`flex-shrink-0 w-12 h-12 rounded-xl border-2 transition-all ${activeIndex === idx ? 'border-indigo-600 scale-110' : 'border-gray-200 opacity-60'}`}>
                    <img src={`data:image/jpeg;base64,${item.image}`} className="w-full h-full object-cover rounded-lg" alt="" />
                  </button>
                ))}
             </div>
          </div>

          {/* Right: Text Output & Tools */}
          <div className="space-y-4 flex flex-col">
              <div className="flex flex-wrap items-center gap-2 bg-indigo-50/50 p-3 rounded-2xl border border-indigo-100/50">
                  <select 
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="bg-white border border-indigo-100 rounded-xl px-2 py-2 text-xs font-bold text-indigo-600 outline-none"
                  >
                    {OCR_LANGUAGES.map(lang => <option key={lang} value={lang}>{lang}</option>)}
                  </select>
                  <button onClick={handleTranslate} disabled={isTranslating} className="flex-1 px-4 py-2 bg-indigo-600 text-white rounded-xl font-bold text-xs disabled:opacity-50">
                    {isTranslating ? '...' : t.translatePage}
                  </button>
                  <button onClick={handleProofread} disabled={isProofreading} className="flex-1 px-4 py-2 bg-white text-indigo-600 border border-indigo-200 rounded-xl font-bold text-xs disabled:opacity-50">
                    {isProofreading ? '...' : t.proofread}
                  </button>
              </div>

              <div className="flex-1 relative bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden min-h-[300px]">
                <textarea
                  value={proposedText !== null ? proposedText : localText}
                  onChange={(e) => proposedText === null && handleTextChange(e.target.value)}
                  readOnly={proposedText !== null}
                  className="w-full h-full p-6 focus:outline-none text-gray-800 leading-relaxed text-sm font-mono"
                  style={{ direction: 'inherit', fontFamily: getFontForLanguage(currentItem.ocrResult?.language) }}
                />
                
                {proposedText !== null && (
                  <div className="absolute inset-0 bg-indigo-50/10 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white p-6 rounded-2xl shadow-2xl border border-indigo-100 text-center max-w-xs animate-in zoom-in-95">
                      <h4 className="font-black text-gray-900 mb-2">Refined by AI</h4>
                      <div className="flex gap-2">
                        <button onClick={() => { handleTextChange(proposedText); setProposedText(null); }} className="flex-1 py-2 bg-indigo-600 text-white rounded-xl font-bold text-xs">{t.acceptChanges}</button>
                        <button onClick={() => setProposedText(null)} className="flex-1 py-2 bg-gray-100 text-gray-600 rounded-xl font-bold text-xs">{t.discardChanges}</button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="absolute top-4 right-4 flex flex-col gap-2">
                    <button onClick={() => { navigator.clipboard.writeText(localText); alert(t.copySuccess); }} className="p-2 bg-white border border-gray-200 rounded-lg hover:text-indigo-600 transition-colors shadow-sm"><svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" /></svg></button>
                    <button onClick={handleDownloadDoc} className="p-2 bg-white border border-gray-200 rounded-lg hover:text-indigo-600 transition-colors shadow-sm"><svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg></button>
                </div>
              </div>
          </div>
      </div>

      {/* Batch Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-gray-100">
        <button onClick={() => onSaveAll(items)} className="py-4 bg-indigo-600 text-white rounded-2xl font-black shadow-lg hover:bg-indigo-700 active:scale-95 transition-all flex items-center justify-center gap-2">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor"><path d="M7.707 10.293a1 1 0 10-1.414 1.414l3 3a1 1 0 001.414 0l3-3a1 1 0 00-1.414-1.414L11 11.586V6h-2v5.586l-1.293-1.293z" /><path d="M5 15a2 2 0 002 2h6a2 2 0 002-2v-5a2 2 0 00-2-2h-1V4a1 1 0 00-1-1H9a1 1 0 00-1 1v2H7a2 2 0 00-2 2v5z" /></svg>
          Sync {items.length} to Drive
        </button>
        <button onClick={handleDownloadAll} className="py-4 bg-white border border-indigo-100 text-indigo-700 rounded-2xl font-bold hover:bg-indigo-50 active:scale-95 transition-all flex items-center justify-center gap-2">
          {t.downloadAll}
        </button>
      </div>

      {/* Navigation Buttons */}
      <div className="flex gap-3">
          <button disabled={activeIndex === 0} onClick={() => setActiveIndex(prev => prev - 1)} className="flex-1 py-3 bg-white border border-gray-200 text-gray-500 rounded-xl font-bold disabled:opacity-30">← {t.previous}</button>
          <button disabled={activeIndex === items.length - 1} onClick={() => setActiveIndex(prev => prev + 1)} className="flex-1 py-3 bg-white border border-gray-200 text-gray-500 rounded-xl font-bold disabled:opacity-30">{t.next} →</button>
      </div>

      {/* CROPPER OVERLAY */}
      {isCropping && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-xl space-y-4">
             <div className="flex justify-between items-center text-white px-2">
                <h3 className="font-black text-xl tracking-tight">CROP & REFINE</h3>
                <button onClick={() => setIsCropping(false)} className="text-gray-400 hover:text-white">Cancel</button>
             </div>
             
             <div 
               className="relative overflow-hidden rounded-xl bg-gray-900 select-none cursor-crosshair aspect-auto max-h-[70vh] flex items-center justify-center"
               onMouseMove={handleCropMove}
               onTouchMove={handleCropMove}
               onMouseUp={() => setDragType(null)}
               onMouseLeave={() => setDragType(null)}
               onTouchEnd={() => setDragType(null)}
             >
                <img ref={cropImgRef} src={`data:image/jpeg;base64,${currentItem.image}`} className="max-w-full max-h-full object-contain pointer-events-none" />
                
                {/* Crop Box Rendering */}
                <div 
                  className="absolute border-2 border-indigo-400 shadow-[0_0_0_2000px_rgba(0,0,0,0.6)] cursor-move flex items-center justify-center"
                  style={{ left: `${cropBox.x}%`, top: `${cropBox.y}%`, width: `${cropBox.w}%`, height: `${cropBox.h}%` }}
                  onMouseDown={() => setDragType('move')}
                  onTouchStart={() => setDragType('move')}
                >
                    {/* Handles */}
                    <div onMouseDown={(e) => { e.stopPropagation(); setDragType('tl'); }} onTouchStart={(e) => { e.stopPropagation(); setDragType('tl'); }} className="absolute -top-3 -left-3 w-6 h-6 bg-indigo-500 rounded-full border-2 border-white cursor-nw-resize shadow-lg"></div>
                    <div onMouseDown={(e) => { e.stopPropagation(); setDragType('br'); }} onTouchStart={(e) => { e.stopPropagation(); setDragType('br'); }} className="absolute -bottom-3 -right-3 w-6 h-6 bg-indigo-500 rounded-full border-2 border-white cursor-se-resize shadow-lg"></div>
                    <div className="w-full h-full border border-white/20 grid grid-cols-3 grid-rows-3 pointer-events-none opacity-40">
                       <div className="border-r border-b border-white/20"></div><div className="border-r border-b border-white/20"></div><div className="border-b border-white/20"></div>
                       <div className="border-r border-b border-white/20"></div><div className="border-r border-b border-white/20"></div><div className="border-b border-white/20"></div>
                       <div className="border-r border-white/20"></div><div className="border-r border-white/20"></div><div></div>
                    </div>
                </div>
             </div>

             <button 
                onClick={applyCrop}
                className="w-full py-5 bg-indigo-600 text-white rounded-2xl font-black shadow-xl hover:bg-indigo-700 active:scale-95 transition-all text-lg"
             >
                Apply Crop & Re-process
             </button>
             <p className="text-center text-gray-400 text-xs">Dragging corners resizes. Dragging the center moves the box.</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReviewState;
