
import React from 'react';
import { translations, SupportedLanguage } from '../translations';

interface ProcessingStateProps {
  uiLang: SupportedLanguage;
}

const ProcessingState: React.FC<ProcessingStateProps> = ({ uiLang }) => {
  const t = translations[uiLang];

  return (
    <div className="flex flex-col items-center justify-center py-20 animate-in fade-in duration-500">
      <div className="relative w-24 h-24 mb-6">
        <div className="absolute inset-0 border-4 border-indigo-100 rounded-full"></div>
        <div className="absolute inset-0 border-4 border-indigo-600 rounded-full border-t-transparent animate-spin"></div>
        <div className="absolute inset-0 flex items-center justify-center">
           <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04M12 21.355r-.015.015V21.355zM12 21.355a11.962 11.962 0 01-8.618-3.04A11.963 11.963 0 0012 2.944a11.963 11.963 0 008.618 15.371A11.962 11.962 0 0112 21.355z" />
          </svg>
        </div>
      </div>
      <h3 className="text-xl font-semibold text-gray-900 mb-2">{t.analyzing}...</h3>
      <p className="text-gray-500 max-w-xs text-center">{t.analyzingDesc}</p>
    </div>
  );
};

export default ProcessingState;
